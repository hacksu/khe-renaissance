import { prisma } from './prisma';
import { Judging, JudgingInputError, lockedTransaction } from './judging';
import { SETTING_KEYS } from './settings';
import { applyFinalTieBreaks, finalTieSignature, finalistCutoff, tallyFinal } from './ranking';

export const DEFAULT_FINALISTS = 8;
const PLACES = 3;

const tableOrder = (a: { tableNumber: string | null; name: string }, b: { tableNumber: string | null; name: string }) =>
	(a.tableNumber ?? '').localeCompare(b.tableNumber ?? '', undefined, { numeric: true }) || a.name.localeCompare(b.name);

async function votingOpen(client: Pick<typeof prisma, 'setting'> = prisma) {
	const row = await client.setting.findUnique({ where: { key: SETTING_KEYS.FINAL_VOTING_OPEN } });
	return row?.value === 'true';
}

async function roundOneClosed(client: Pick<typeof prisma, 'setting'> = prisma) {
	const row = await client.setting.findUnique({ where: { key: SETTING_KEYS.ROUND_ONE_CLOSED } });
	return row?.value === 'true';
}

export const Final = {
	placesPerBallot: (finalistCount: number) => Math.min(PLACES, finalistCount),

	closeRoundOne: async () => {
		return lockedTransaction(async (tx) => {
			if (await tx.finalist.count() > 0) throw new JudgingInputError('A final is already set up.');
			await tx.setting.upsert({
				where: { key: SETTING_KEYS.ROUND_ONE_CLOSED },
				create: { key: SETTING_KEYS.ROUND_ONE_CLOSED, value: 'true' },
				update: { value: 'true' }
			});
			await tx.tableVisit.deleteMany({ where: { status: 'assigned' } });
		});
	},

	start: async (size: number) => {
		if (!Number.isInteger(size) || size < 2) throw new JudgingInputError('A final needs at least 2 teams.');
		return lockedTransaction(async (tx) => {
			if (await tx.finalist.count() > 0) throw new JudgingInputError('A final is already set up.');
			if (!await roundOneClosed(tx)) throw new JudgingInputError('Close round 1 before locking finalists.');
			const active = await tx.tableVisit.count({ where: { status: 'active' } });
			const pending = await tx.pairComparison.count({ where: { results: { none: {} } } });
			if (active > 0 || pending > 0) {
				throw new JudgingInputError(`Round 1 still has ${active} active visits and ${pending} unfinished comparisons.`);
			}
			const { results, rankingSettled } = await Judging.getAllProjectScores(tx);
			if (!rankingSettled) throw new JudgingInputError('The quality ranking has not settled. Finalists cannot be locked yet.');
			const { selected, tied, cleanSizes } = finalistCutoff(Object.values(results).flat(), size);
			if (selected.length < 2) throw new JudgingInputError('At least 2 teams need comparisons before a final.');
			if (tied.length > 0) {
				throw new JudgingInputError(`${tied.map((p) => p.name).join(', ')} are tied at the cutoff. Lock ${cleanSizes.join(' or ')} teams instead.`);
			}
			await tx.finalist.createMany({ data: selected.map((p, i) => ({ projectId: p.id, seed: i + 1 })) });
			await tx.setting.deleteMany({ where: { key: SETTING_KEYS.FINAL_VOTING_OPEN } });
			return selected.length;
		});
	},

	cancel: async () => {
		return lockedTransaction(async (tx) => {
			await tx.finalVote.deleteMany({});
			await tx.finalist.deleteMany({});
			await tx.setting.deleteMany({
				where: { key: { in: [SETTING_KEYS.FINAL_VOTING_OPEN, SETTING_KEYS.ROUND_ONE_CLOSED] } }
			});
		});
	},

	setVoting: async (open: boolean) => {
		return lockedTransaction(async (tx) => {
			if (open && await tx.finalist.count() === 0) throw new JudgingInputError('Set up the final first.');
			if (open) {
				if (!await votingOpen(tx)) await tx.finalTieBreak.deleteMany({});
				await tx.setting.upsert({
					where: { key: SETTING_KEYS.FINAL_VOTING_OPEN },
					update: { value: 'true' },
					create: { key: SETTING_KEYS.FINAL_VOTING_OPEN, value: 'true' }
				});
			} else {
				await tx.setting.deleteMany({ where: { key: SETTING_KEYS.FINAL_VOTING_OPEN } });
			}
		});
	},

	forJudge: async (judgeId: string) => {
		const [finalists, open, myVotes, closed, pending] = await Promise.all([
			prisma.finalist.findMany({ include: { project: { select: { id: true, name: true, tableNumber: true } } } }),
			votingOpen(),
			prisma.finalVote.findMany({ where: { judgeId }, orderBy: { place: 'asc' }, select: { projectId: true, place: true } }),
			roundOneClosed(),
			Judging.nextPendingComparison(judgeId)
		]);
		return {
			started: finalists.length > 0,
			roundOneClosed: closed || finalists.length > 0,
			pendingComparisonId: pending?.id ?? null,
			votingOpen: open,
			places: Final.placesPerBallot(finalists.length),
			finalists: finalists.map((f) => f.project).sort(tableOrder),
			myVotes
		};
	},

	submitBallot: async (judgeId: string, picks: string[], watchedAll: boolean) => {
		if (!watchedAll) throw new JudgingInputError('Only judges who watched every finalist presentation can vote.');
		return lockedTransaction(async (tx) => {
			if (!await votingOpen(tx)) throw new JudgingInputError('Voting is not open.');
			const finalistIds = new Set((await tx.finalist.findMany({ select: { projectId: true } })).map((f) => f.projectId));
			const places = Final.placesPerBallot(finalistIds.size);
			if (picks.length !== places || new Set(picks).size !== places || picks.some((id) => !finalistIds.has(id))) {
				throw new JudgingInputError(`Pick ${places} different finalists.`);
			}
			if (await tx.finalVote.count({ where: { judgeId } }) > 0) throw new JudgingInputError('You have already voted.');
			await tx.finalVote.createMany({ data: picks.map((projectId, i) => ({ judgeId, projectId, place: i + 1 })) });
		});
	},

	resolveTie: async (projectIds: string[], reason: string, staffId: string) => {
		if (!reason.trim()) throw new JudgingInputError('Record a reason for the tie-break.');
		return lockedTransaction(async (tx) => {
			const staff = await tx.user.findUnique({ where: { id: staffId }, select: { role: true } });
			if (staff?.role !== 'staff') throw new JudgingInputError('Only staff can record a tie-break.');
			if (await votingOpen(tx)) throw new JudgingInputError('Close voting before recording a tie-break.');
			const [finalists, votes] = await Promise.all([
				tx.finalist.findMany({ select: { projectId: true }, orderBy: { seed: 'asc' } }),
				tx.finalVote.findMany({ select: { projectId: true, place: true } })
			]);
			if (votes.length === 0) throw new JudgingInputError('There are no final votes to break a tie.');
			const standings = tallyFinal(finalists.map((f) => f.projectId), votes, Final.placesPerBallot(finalists.length));
			const first = standings.find((row) => row.projectId === projectIds[0]);
			if (!first?.tied || first.rank > PLACES) throw new JudgingInputError('Select a tied group that affects the podium.');
			const group = standings.filter((row) => row.rank === first.rank);
			const ids = new Set(group.map((row) => row.projectId));
			if (projectIds.length !== group.length || new Set(projectIds).size !== group.length ||
				projectIds.some((id) => !ids.has(id))) {
				throw new JudgingInputError('Put every team in this tied group in a different position.');
			}
			await tx.finalTieBreak.deleteMany({ where: { projectId: { in: projectIds } } });
			const signature = finalTieSignature(group);
			await tx.finalTieBreak.createMany({
				data: projectIds.map((projectId, i) => ({
					projectId, position: i + 1, signature, reason: reason.trim(), resolvedById: staffId
				}))
			});
		});
	},

	staffView: async () => {
		const [finalists, votes, judges, open, closed, active, pending, tieBreaks] = await Promise.all([
			prisma.finalist.findMany({
				orderBy: { seed: 'asc' },
				include: { project: { select: { name: true, tableNumber: true, Track: { select: { name: true } } } } }
			}),
			prisma.finalVote.findMany({ select: { judgeId: true, projectId: true, place: true } }),
			prisma.user.findMany({ where: { role: 'judge' }, select: { id: true, name: true }, orderBy: { name: 'asc' } }),
			votingOpen(),
			roundOneClosed(),
			prisma.tableVisit.findMany({
				where: { status: 'active' },
				select: { id: true, judge: { select: { name: true } }, project: { select: { name: true } } }
			}),
			prisma.pairComparison.findMany({
				where: { results: { none: {} } },
				select: { id: true, judge: { select: { name: true } }, projectA: { select: { name: true } }, projectB: { select: { name: true } } }
			}),
			prisma.finalTieBreak.findMany()
		]);
		const places = Final.placesPerBallot(finalists.length);
		const byId = new Map(finalists.map((f) => [f.projectId, f]));
		const voted = new Set(votes.map((v) => v.judgeId));
		const standings = applyFinalTieBreaks(tallyFinal(finalists.map((f) => f.projectId), votes, places), tieBreaks).map((row) => {
			const finalist = byId.get(row.projectId)!;
			return {
				...row,
				seed: finalist.seed,
				name: finalist.project.name,
				tableNumber: finalist.project.tableNumber,
				track: finalist.project.Track?.name ?? 'General'
			};
		});
		const tiedRanks = new Set(standings.filter((row) => row.tied && row.rank <= places).map((row) => row.rank));
		return {
			started: finalists.length > 0,
			roundOneClosed: closed || finalists.length > 0,
			activeVisits: active.map((v) => ({ id: v.id, judgeName: v.judge.name, projectName: v.project.name })),
			pendingComparisons: pending.map((c) => ({ id: c.id, judgeName: c.judge.name, projectAName: c.projectA.name, projectBName: c.projectB.name })),
			tieGroups: open || voted.size === 0 ? [] : [...tiedRanks].map((rank) => ({
				rank,
				teams: standings.filter((row) => row.rank === rank).map((row) => ({ projectId: row.projectId, name: row.name }))
			})),
			votingOpen: open,
			places,
			standings,
			ballots: voted.size,
			notVoted: judges.filter((j) => !voted.has(j.id)).map((j) => j.name)
		};
	}
};
