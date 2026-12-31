import { Prisma } from '@prisma/client';
import { prisma } from './prisma';
import { bradleyTerryScores, judgeAdjustedRatings, UNCOMPARED_SCORE, type PairResult, type Rating } from './ranking';
import { comparisonEvidence, type JudgeComparison } from './evidence';
import { SETTING_KEYS } from './settings';
import { QUALITY_SLUGS, canonicalComparison, trackPrizeEligibility } from './criteria';
import { DEFAULT_TABLE_MINUTES } from './capacity';
import type { TableVisit, PairComparison } from '@prisma/client';

export type { TableVisit, PairComparison };

const ASSIGNMENT_LOCK_KEY = BigInt(724061);
const THEME_KEY = 'theme';
const OPEN_STATUSES = ['assigned', 'active'];
const TRANSACTION_OPTIONS = { maxWait: 15_000, timeout: 20_000 };
const BUSY_CODES = new Set(['P2024', 'P2028', 'P2034']);

export class JudgingInputError extends Error {}

export const SERVER_BUSY_MESSAGE = 'The server is busy. Wait a few seconds and try again.';

export function isServerBusy(error: unknown): boolean {
	if (!(error instanceof Prisma.PrismaClientKnownRequestError)) return false;
	return BUSY_CODES.has(error.code) || (error.code === 'P2010' && error.meta?.code === '55P03');
}

export async function lockedTransaction<T>(work: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
	for (let attempt = 0; ; attempt++) {
		try {
			return await prisma.$transaction(async (tx) => {
				await tx.$executeRaw`SET LOCAL lock_timeout = '10s'`;
				await tx.$executeRaw`SELECT pg_advisory_xact_lock(${ASSIGNMENT_LOCK_KEY})`;
				return work(tx);
			}, TRANSACTION_OPTIONS);
		} catch (error) {
			if (attempt > 0 || !isServerBusy(error)) throw error;
			await new Promise((resolve) => setTimeout(resolve, 200 + Math.random() * 800));
		}
	}
}

function spreadKey(judgeId: string, projectId: string): number {
	let hash = 0x811c9dc5;
	for (const char of `${judgeId}:${projectId}`) {
		hash ^= char.charCodeAt(0);
		hash = Math.imul(hash, 0x01000193);
	}
	hash ^= hash >>> 16;
	hash = Math.imul(hash, 0x85ebca6b);
	hash ^= hash >>> 13;
	hash = Math.imul(hash, 0xc2b2ae35);
	hash ^= hash >>> 16;
	return hash >>> 0;
}

async function assignedCutoff(client: Prisma.TransactionClient): Promise<Date> {
	const setting = await client.setting.findUnique({ where: { key: SETTING_KEYS.TIME_PER_TABLE } });
	const parsedMinutes = setting ? parseInt(setting.value, 10) : NaN;
	const timePerTable = Number.isNaN(parsedMinutes) ? DEFAULT_TABLE_MINUTES : parsedMinutes;
	const [{ now }] = await client.$queryRaw<{ now: Date }[]>`SELECT clock_timestamp() AS now`;
	return new Date(now.getTime() - 2 * timePerTable * 60_000);
}

function isInProgress(visit: { status: string; assignedAt: Date }, cutoff: Date): boolean {
	return visit.status === 'active' || (visit.status === 'assigned' && visit.assignedAt >= cutoff);
}

function blocksVisit(other: Pick<TableVisit, 'id' | 'judgeId' | 'status' | 'assignedAt'>, own: TableVisit, cutoff: Date) {
	if (other.judgeId === own.judgeId || !isInProgress(other, cutoff)) return false;
	return other.status === 'active' || own.assignedAt < cutoff ||
		other.assignedAt < own.assignedAt ||
		(other.assignedAt.getTime() === own.assignedAt.getTime() && other.id < own.id);
}

export type JudgeWithVisit = {
	id: string;
	name: string;
	email: string;
	role: string | null;
	judgeTrackId: string | null;
	judgeTrack: { name: string } | null;
	manualMode: boolean;
	_count: { tableVisits: number };
	tableVisits: (TableVisit & {
		project: {
			name: string;
			tableNumber: string | null;
		};
	})[];
};

export const Judging = {
	assignNextTable: async (judgeId: string): Promise<TableVisit | null> => {

		return await lockedTransaction(async (tx) => {
			const existing = await tx.tableVisit.findFirst({
				where: { judgeId, status: { in: OPEN_STATUSES } },
				orderBy: [{ status: 'asc' }, { sequence: 'asc' }]
			});
			if (existing?.status === 'active') return existing;
			if (await tx.finalist.count() > 0) return null;
			const roundOneClosed = await tx.setting.findUnique({ where: { key: SETTING_KEYS.ROUND_ONE_CLOSED } });
			if (roundOneClosed?.value === 'true') return null;

			const cutoff = await assignedCutoff(tx);

			const [judge, projects, visits, comparedAsA, comparedAsB, myVisits, queue, maxWaitSetting, [{ now }]] = await Promise.all([
				tx.user.findUnique({ where: { id: judgeId }, select: { judgeTrackId: true, manualMode: true } }),
				tx.project.findMany({
					where: { tableNumber: { not: null } }
				}),
				tx.tableVisit.findMany({
					select: { id: true, projectId: true, judgeId: true, status: true, assignedAt: true, startedAt: true }
				}),
				tx.pairComparison.groupBy({
					by: ['projectAId'],
					where: { results: { some: {} } },
					_count: { id: true }
				}),
				tx.pairComparison.groupBy({
					by: ['projectBId'],
					where: { results: { some: {} } },
					_count: { id: true }
				}),
				tx.tableVisit.findMany({
					where: { judgeId },
					select: { id: true, projectId: true, sequence: true, status: true },
					orderBy: { sequence: 'desc' }
				}),
				tx.manualAssignment.findMany({ where: { judgeId }, select: { projectId: true } }),
				tx.setting.findUnique({ where: { key: SETTING_KEYS.TRACK_MAX_WAIT } }),
				tx.$queryRaw<{ now: Date }[]>`SELECT clock_timestamp() AS now`
			]);

			const manual = judge?.manualMode ?? false;
			const queued = new Set(queue.map((q) => q.projectId));
			const judgeTrackId = manual ? null : judge?.judgeTrackId ?? null;
			const closedIds = new Set(
				myVisits.filter((v) => !manual || v.status === 'completed' || OPEN_STATUSES.includes(v.status)).map((v) => v.projectId)
			);

			const visitCountMap = new Map<string, number>();
			const occupiedIds = new Set<string>();
			for (const v of visits) {
				const inProgress = isInProgress(v, cutoff);
				if (v.status === 'completed' || v.status === 'missing' || inProgress) {
					visitCountMap.set(v.projectId, (visitCountMap.get(v.projectId) ?? 0) + 1);
				}
				if (v.judgeId !== judgeId && inProgress &&
					(!existing || v.projectId !== existing.projectId || blocksVisit(v, existing, cutoff))) {
					occupiedIds.add(v.projectId);
				}
			}

			const compCountMap = new Map<string, number>();
			for (const r of comparedAsA) compCountMap.set(r.projectAId, (compCountMap.get(r.projectAId) ?? 0) + r._count.id);
			for (const r of comparedAsB) compCountMap.set(r.projectBId, (compCountMap.get(r.projectBId) ?? 0) + r._count.id);

			const floorOrder = [...projects].sort((a, b) =>
				a.tableNumber!.localeCompare(b.tableNumber!, undefined, { numeric: true })
			);
			const position = new Map(floorOrder.map((p, i) => [p.id, i]));
			const lastCompleted = myVisits.find((v) => v.status === 'completed');
			const lastPosition = lastCompleted ? position.get(lastCompleted.projectId) : undefined;
			const maxWait = maxWaitSetting ? parseInt(maxWaitSetting.value, 10) : NaN;
			const waitedTooLong = judgeTrackId !== null && existing !== null && !Number.isNaN(maxWait) &&
				occupiedIds.has(existing.projectId) && now.getTime() - existing.assignedAt.getTime() >= maxWait * 60_000;

			const score = (p: (typeof projects)[number]) => {
				return {
					p,
					isTrackMatch: judgeTrackId !== null && p.trackId === judgeTrackId,
					occupied: occupiedIds.has(p.id),
					visitCount: visitCountMap.get(p.id) ?? 0,
					distance: lastPosition === undefined
						? (manual ? position.get(p.id)! : 0)
						: (position.get(p.id)! - lastPosition + floorOrder.length) % floorOrder.length,
					compCount: compCountMap.get(p.id) ?? 0,
					spread: spreadKey(judgeId, p.id)
				};
			};
			type Scored = ReturnType<typeof score>;
			const rank = (a: Scored, b: Scored) => {
				if (waitedTooLong && a.occupied !== b.occupied) return a.occupied ? 1 : -1;
				if (judgeTrackId !== null && a.isTrackMatch !== b.isTrackMatch) return a.isTrackMatch ? -1 : 1;
				if (a.occupied !== b.occupied) return a.occupied ? 1 : -1;
				if (!manual && a.visitCount !== b.visitCount) return a.visitCount - b.visitCount;
				if (a.distance !== b.distance) return a.distance - b.distance;
				return a.compCount - b.compCount || a.spread - b.spread;
			};

			const best = projects
				.filter((p) => !closedIds.has(p.id) && (!manual || queued.has(p.id)))
				.map(score)
				.sort(rank)[0];

			const reserve = async (projectId: string, sequence: number) => {
				const previous = myVisits.find((v) => v.projectId === projectId);
				if (previous) {
					return tx.tableVisit.update({
						where: { id: previous.id },
						data: { status: 'assigned', sequence, assignedAt: now, startedAt: null, completedAt: null }
					});
				}
				return tx.tableVisit.create({ data: { judgeId, projectId, sequence, status: 'assigned', assignedAt: now } });
			};

			if (existing) {
				const current = projects.find((p) => p.id === existing.projectId);
				const dropped = manual && !queued.has(existing.projectId);
				if (!dropped && (!current || !occupiedIds.has(current.id) || !best || best.occupied ||
					(judgeTrackId !== null && !waitedTooLong && current.trackId === judgeTrackId && !best.isTrackMatch))) {
					return existing;
				}
				await tx.tableVisit.delete({ where: { id: existing.id } });
				return best ? reserve(best.p.id, existing.sequence) : null;
			}

			if (!best) return null;
			const maxSeq = myVisits.reduce((max, v) => Math.max(max, v.sequence), 0);
			return reserve(best.p.id, maxSeq + 1);
		});
	},

	tableOccupant: async (judgeId: string, projectId: string, client: Prisma.TransactionClient = prisma) => {
		const cutoff = await assignedCutoff(client);
		const visits = await client.tableVisit.findMany({
			where: { projectId, status: { in: OPEN_STATUSES } },
			orderBy: [{ assignedAt: 'asc' }, { id: 'asc' }]
		});
		const own = visits.find((v) => v.judgeId === judgeId);
		if (!own || own.status === 'active') return null;
		const blocking = visits.filter((v) => blocksVisit(v, own, cutoff));
		return blocking.find((v) => v.status === 'active') ?? blocking[0] ?? null;
	},

	reportMissing: async (judgeId: string, visitId: string): Promise<boolean> => {
		return lockedTransaction(async (tx) => {
			const visit = await tx.tableVisit.findUnique({ where: { id: visitId } });
			if (!visit || visit.judgeId !== judgeId || !OPEN_STATUSES.includes(visit.status)) return false;
			if (await Judging.tableOccupant(judgeId, visit.projectId, tx)) return false;
			const [{ now }] = await tx.$queryRaw<{ now: Date }[]>`SELECT clock_timestamp() AS now`;
			const { count } = await tx.tableVisit.updateMany({
				where: { id: visitId, judgeId, status: { in: OPEN_STATUSES } },
				data: { status: 'missing', completedAt: now }
			});
			if (count > 0) await tx.manualAssignment.deleteMany({ where: { judgeId, projectId: visit.projectId } });
			return count > 0;
		});
	},

	releaseVisit: async (visitId: string): Promise<boolean> => {
		return lockedTransaction(async (tx) => {
			const visit = await tx.tableVisit.findUnique({ where: { id: visitId } });
			if (!visit) return false;
			const [{ now }] = await tx.$queryRaw<{ now: Date }[]>`SELECT clock_timestamp() AS now`;
			const { count } = await tx.tableVisit.updateMany({
				where: { id: visitId, status: { in: OPEN_STATUSES } },
				data: { status: 'released', completedAt: now }
			});
			if (count > 0) await tx.manualAssignment.deleteMany({ where: { judgeId: visit.judgeId, projectId: visit.projectId } });
			return count > 0;
		});
	},

	releaseJudge: async (judgeId: string): Promise<void> => {
		await lockedTransaction(async (tx) => {
			const [{ now }] = await tx.$queryRaw<{ now: Date }[]>`SELECT clock_timestamp() AS now`;
			await tx.tableVisit.updateMany({
				where: { judgeId, status: { in: OPEN_STATUSES } },
				data: { status: 'released', completedAt: now }
			});
			await tx.pairComparison.deleteMany({ where: { judgeId, results: { none: {} } } });
			await tx.manualAssignment.deleteMany({ where: { judgeId } });
		});
	},

	discardComparison: async (comparisonId: string): Promise<boolean> => {
		return lockedTransaction(async (tx) => {
			const { count } = await tx.pairComparison.deleteMany({ where: { id: comparisonId, results: { none: {} } } });
			return count > 0;
		});
	},

	startJudging: async (judgeId: string, visitId: string): Promise<TableVisit | null> => {
		return lockedTransaction(async (tx) => {
			const visit = await tx.tableVisit.findUnique({ where: { id: visitId } });
			if (!visit) return null;
			if (visit.judgeId !== judgeId) throw new Error('TableVisit does not belong to this judge');
			if (visit.status === 'active') return visit;
			const firstOpen = await tx.tableVisit.findFirst({
				where: { judgeId, status: { in: OPEN_STATUSES } },
				orderBy: [{ status: 'asc' }, { sequence: 'asc' }]
			});
			if (firstOpen?.id !== visit.id) return null;
			if (visit.status !== 'assigned' || await Judging.tableOccupant(judgeId, visit.projectId, tx)) return null;
			const [{ now }] = await tx.$queryRaw<{ now: Date }[]>`SELECT clock_timestamp() AS now`;
			const { count } = await tx.tableVisit.updateMany({
				where: { id: visitId, status: 'assigned' },
				data: { status: 'active', startedAt: now }
			});
			return count ? tx.tableVisit.findUnique({ where: { id: visitId } }) : null;
		});
	},

	getActiveVisit: async (judgeId: string, visitId: string) => {
		const visit = await prisma.tableVisit.findUnique({
			where: { id: visitId },
			include: {
				project: { include: { Track: true } }
			}
		});
		if (!visit || visit.judgeId !== judgeId || visit.status !== 'active') {
			throw new Error('TableVisit not found, finished, or not this judge\'s');
		}
		const criteria = await prisma.judgingCriterion.findMany({
			orderBy: { order: 'asc' }
		});
		const previous = await prisma.tableVisit.findFirst({
			where: { judgeId, status: 'completed', sequence: { lt: visit.sequence } },
			select: { id: true }
		});
		return { visit, criteria, hasPrevious: previous !== null };
	},

	submitFeedback: async (
		judgeId: string,
		visitId: string,
		input: {
			feedback: string;
			categoryScores: { criterionId: string; score: number }[];
			trackFitScore: number | null;
			shownTrackId: string | null;
			themeAttempted: boolean | null;
			themeScore: number | null;
		}
	): Promise<{ nextVisit: TableVisit | null; comparison: PairComparison | null }> => {
		const { feedback, categoryScores, trackFitScore, shownTrackId, themeAttempted, themeScore } = input;
		let nextVisit: TableVisit | null = null;
		let comparison: PairComparison | null = null;

		await lockedTransaction(async (tx) => {
			const current = await tx.tableVisit.findUnique({
				where: { id: visitId },
				include: { project: { select: { trackId: true } } }
			});
			if (!current || current.judgeId !== judgeId) {
				throw new Error('TableVisit not found or does not belong to this judge');
			}
			if (current.status !== 'active' && current.status !== 'completed') {
				throw new Error('This visit is no longer active. Return to the dashboard.');
			}
			if (current.status === 'active' && current.project.trackId !== shownTrackId) {
				throw new JudgingInputError("This team's track changed while you were judging. Rate Track Fit again for its current track.");
			}
			const [{ now }] = await tx.$queryRaw<{ now: Date }[]>`SELECT clock_timestamp() AS now`;

			const { count } = await tx.tableVisit.updateMany({
				where: { id: visitId, status: 'active' },
				data: {
					status: 'completed',
					completedAt: now,
					feedback,
					trackFitScore,
					trackFitTrackId: trackFitScore === null ? null : current.project.trackId,
					themeAttempted,
					themeScore: themeAttempted ? themeScore : null
				}
			});

			if (count === 0) {
				comparison = await tx.pairComparison.findFirst({
					where: { judgeId, projectBId: current.projectId, results: { none: {} } },
					orderBy: { createdAt: 'asc' }
				});
				return;
			}

			if (categoryScores.length > 0) {
				await tx.visitCategoryScore.createMany({
					data: categoryScores.map(({ criterionId, score }) => ({ visitId, criterionId, score })),
					skipDuplicates: true
				});
			}

			if (current.sequence > 1) {
				const prev = await tx.tableVisit.findFirst({
					where: { judgeId, status: 'completed', sequence: { lt: current.sequence } },
					orderBy: { sequence: 'desc' }
				});

				if (prev) {
					comparison = await tx.pairComparison.create({
						data: {
							judgeId,
							projectAId: prev.projectId,
							projectBId: current.projectId,
							comment: ''
						}
					});
				}
			}
		});

		nextVisit = await Judging.assignNextTable(judgeId);

		return { nextVisit, comparison };
	},

	getComparison: async (judgeId: string, comparisonId: string) => {
		const comparison = await prisma.pairComparison.findUnique({
			where: { id: comparisonId },
			include: {
				projectA: { include: { Track: true } },
				projectB: { include: { Track: true } },
				results: { select: { id: true }, take: 1 }
			}
		});
		if (!comparison || comparison.judgeId !== judgeId) {
			throw new Error('PairComparison not found or does not belong to this judge');
		}

		const criteria = await prisma.judgingCriterion.findMany({
			where: { slug: { in: QUALITY_SLUGS } },
			orderBy: { order: 'asc' }
		});

		return { comparison, criteria, submitted: comparison.results.length > 0 };
	},

	submitComparison: async (
		judgeId: string,
		comparisonId: string,
		results: { criterionId: string; winner: string }[]
	) => {
		return await lockedTransaction(async (tx) => {
			const comparison = await tx.pairComparison.findUnique({
				where: { id: comparisonId },
				include: { results: { select: { id: true }, take: 1 } }
			});
			if (!comparison || comparison.judgeId !== judgeId) {
				throw new Error('PairComparison not found or does not belong to this judge');
			}
			if (comparison.results.length > 0) return { count: 0 };

			const criteria = await tx.judgingCriterion.findMany({
				where: { slug: { in: QUALITY_SLUGS } },
				select: { id: true }
			});
			const ballot = canonicalComparison(criteria.map((c) => c.id), results);
			if (!ballot) throw new JudgingInputError('Pick one team for every category.');

			return await tx.pairCriterionResult.createMany({
				data: ballot.map((r) => ({
					pairComparisonId: comparisonId,
					criterionId: r.criterionId,
					winner: r.winner
				})),
				skipDuplicates: true
			});
		});
	},

	nextPendingComparison: async (judgeId: string): Promise<PairComparison | null> => {
		return await prisma.pairComparison.findFirst({
			where: { judgeId, results: { none: {} } },
			orderBy: { createdAt: 'asc' }
		});
	},

	getAllProjectScores: async (client: Prisma.TransactionClient = prisma) => {
		const [projects, allCriteria, allResults, allVisits, allCategoryScores] = await Promise.all([
			client.project.findMany({ include: { Track: true } }),
			client.judgingCriterion.findMany({ orderBy: { order: 'asc' } }),
			client.pairCriterionResult.findMany({
				where: { winner: { in: ['A', 'B'] } },
				select: {
					criterionId: true,
					winner: true,
					pairComparison: { select: { id: true, judgeId: true, projectAId: true, projectBId: true } }
				}
			}),
			client.tableVisit.findMany({
				select: { projectId: true, judgeId: true, status: true, trackFitScore: true, trackFitTrackId: true, themeAttempted: true, themeScore: true }
			}),
			client.visitCategoryScore.findMany({
				select: { criterionId: true, score: true, visit: { select: { projectId: true, judgeId: true } } }
			})
		]);

		const optionalCriteria = allCriteria.filter((c) => c.optional);
		const coreCriteria = allCriteria.filter((c) => QUALITY_SLUGS.includes(c.slug));
		const coreIds = new Set(coreCriteria.map((c) => c.id));

		const resultsByCriterion = new Map<string, PairResult[]>();
		const comparisonsByProject = new Map<string, Set<string>>();
		const comparisons = new Map<string, JudgeComparison>();
		for (const r of allResults) {
			if (!coreIds.has(r.criterionId)) continue;
			comparisons.set(r.pairComparison.id, r.pairComparison);
			const { id, projectAId, projectBId } = r.pairComparison;
			const [winner, loser] = r.winner === 'A' ? [projectAId, projectBId] : [projectBId, projectAId];
			const list = resultsByCriterion.get(r.criterionId) ?? [];
			list.push({ winner, loser });
			resultsByCriterion.set(r.criterionId, list);
			for (const projectId of [projectAId, projectBId]) {
				const seen = comparisonsByProject.get(projectId) ?? new Set<string>();
				seen.add(id);
				comparisonsByProject.set(projectId, seen);
			}
		}
		const coreFits = new Map(
			coreCriteria.map((c) => [c.id, bradleyTerryScores(resultsByCriterion.get(c.id) ?? [])])
		);
		const coreScoresByCriterion = new Map([...coreFits].map(([id, fit]) => [id, fit.scores]));
		const rankingSettled = [...coreFits.values()].every((fit) => fit.converged);
		const evidence = comparisonEvidence([...comparisons.values()]);
		const projectTrack = new Map(projects.map((p) => [p.id, p.trackId]));

		const trackFitMap = new Map<string, { sum: number; count: number }>();
		const themeMap = new Map<string, { yesCount: number; totalVotes: number }>();
		const missingReports = new Map<string, number>();
		const ratings: Rating[] = allCategoryScores.map((s) => ({
			judgeId: s.visit.judgeId,
			projectId: s.visit.projectId,
			key: s.criterionId,
			score: s.score
		}));
		for (const v of allVisits) {
			if (v.status === 'missing') missingReports.set(v.projectId, (missingReports.get(v.projectId) ?? 0) + 1);
			if (v.status === 'completed' && v.trackFitScore != null && v.trackFitScore >= 1 && v.trackFitScore <= 5 &&
				v.trackFitTrackId !== null && v.trackFitTrackId === projectTrack.get(v.projectId)) {
				const t = trackFitMap.get(v.projectId) ?? { sum: 0, count: 0 };
				t.sum += v.trackFitScore;
				t.count += 1;
				trackFitMap.set(v.projectId, t);
			}
			if (v.themeAttempted != null) {
				const t = themeMap.get(v.projectId) ?? { yesCount: 0, totalVotes: 0 };
				t.totalVotes += 1;
				if (v.themeAttempted) t.yesCount += 1;
				themeMap.set(v.projectId, t);
			}
			if (v.themeAttempted && v.themeScore != null) {
				ratings.push({ judgeId: v.judgeId, projectId: v.projectId, key: THEME_KEY, score: v.themeScore });
			}
		}
		const adjustedRatings = judgeAdjustedRatings(ratings);

		const calculated = projects.map((p) => {
			const ranked = coreCriteria.some((c) => coreScoresByCriterion.get(c.id)!.has(p.id));
			const coreScore = ranked
				? coreCriteria.reduce((sum, c) => sum + (coreScoresByCriterion.get(c.id)!.get(p.id) ?? UNCOMPARED_SCORE), 0)
				: null;

			const optionalRatings: Record<string, number | null> = {};
			const optionalScores: Record<string, number | null> = {};
			for (const c of optionalCriteria) {
				const rating = adjustedRatings.get(c.id)?.get(p.id) ?? null;
				optionalRatings[c.id] = rating;
				optionalScores[c.id] = rating === null ? null : Math.min(1, Math.max(0, (rating - 1) / 4));
			}

			const trackFit = trackFitMap.get(p.id);
			const trackFitScore = trackFit ? trackFit.sum / trackFit.count : null;
			const theme = themeMap.get(p.id);
			const themeScore = adjustedRatings.get(THEME_KEY)?.get(p.id) ?? null;

			return {
				id: p.id,
				name: p.name,
				track: p.Track?.name ?? p.track ?? 'General',
				trackId: p.trackId,
				trackEligibility: trackPrizeEligibility(p.trackId, trackFitScore, trackFit?.count ?? 0),
				tableNumber: p.tableNumber,
				coreScore,
				optionalScores,
				optionalRatings,
				judgementCount: comparisonsByProject.get(p.id)?.size ?? 0,
				judgeCount: evidence.judgeCount(p.id),
				comparisonGroup: evidence.group(p.id),
				missingReportCount: missingReports.get(p.id) ?? 0,
				trackFitScore,
				trackFitCount: trackFit?.count ?? 0,
				themeAttemptedCount: theme?.yesCount ?? 0,
				themeTotalVisits: theme?.totalVotes ?? 0,
				themeScore
			};
		});

		const byCoreScore = (a: { coreScore: number | null }, b: { coreScore: number | null }) => {
			if (a.coreScore === null || b.coreScore === null) {
				return (a.coreScore === null ? 1 : 0) - (b.coreScore === null ? 1 : 0);
			}
			return b.coreScore - a.coreScore;
		};

		const grouped: Record<string, typeof calculated> = {};
		for (const p of calculated) {
			const track = p.track || 'General';
			if (!grouped[track]) grouped[track] = [];
			grouped[track].push(p);
		}
		for (const track in grouped) {
			grouped[track].sort(byCoreScore);
		}

		const theme = calculated
			.filter((p) => p.themeScore !== null)
			.sort((a, b) => b.themeScore! - a.themeScore!);

		return { results: grouped, optionalCriteria, theme, rankingSettled };
	},

	getAllJudges: async (): Promise<JudgeWithVisit[]> => {
		return (await prisma.user.findMany({
			where: { role: 'judge' },
			include: {
				judgeTrack: { select: { name: true } },
				tableVisits: {
					where: { status: { in: OPEN_STATUSES } },
					include: {
						project: { select: { name: true, tableNumber: true } }
					},
					orderBy: [{ status: 'asc' }, { sequence: 'asc' }],
					take: 1
				},
				_count: {
					select: {
						tableVisits: { where: { status: 'completed' } }
					}
				}
			},
			orderBy: { name: 'asc' }
		})) as JudgeWithVisit[];
	},

	clearAllScores: async () => {
		return lockedTransaction(async (tx) => {
			await tx.finalVote.deleteMany({});
			await tx.finalist.deleteMany({});
			await tx.setting.deleteMany({ where: { key: { in: [SETTING_KEYS.FINAL_VOTING_OPEN, SETTING_KEYS.ROUND_ONE_CLOSED] } } });
			await tx.pairCriterionResult.deleteMany({});
			await tx.pairComparison.deleteMany({});
			await tx.visitCategoryScore.deleteMany({});
			await tx.tableVisit.deleteMany({});
		});
	},

	setJudgeTrack: async (userId: string, judgeTrackId: string | null) => {
		return lockedTransaction(async (tx) => {
			const judge = await tx.user.findUnique({ where: { id: userId }, select: { judgeTrackId: true } });
			if (!judge || judge.judgeTrackId === judgeTrackId) return;
			await tx.user.update({ where: { id: userId }, data: { judgeTrackId } });
			await tx.tableVisit.deleteMany({ where: { judgeId: userId, status: 'assigned' } });
		});
	},

	capacityInputs: async () => {
		const [endsAt, timePerTable, workingJudges, unseenTeams, [{ now }]] = await Promise.all([
			prisma.setting.findUnique({ where: { key: SETTING_KEYS.JUDGING_ENDS_AT } }),
			prisma.setting.findUnique({ where: { key: SETTING_KEYS.TIME_PER_TABLE } }),
			prisma.user.count({ where: { role: 'judge', tableVisits: { some: { status: { in: OPEN_STATUSES } } } } }),
			prisma.project.count({ where: { tableNumber: { not: null }, tableVisits: { none: { status: { in: ['completed', 'active'] } } } } }),
			prisma.$queryRaw<{ now: Date }[]>`SELECT clock_timestamp() AS now`
		]);
		const endsAtDate = endsAt ? new Date(endsAt.value) : null;
		const minutes = timePerTable ? parseInt(timePerTable.value, 10) : NaN;
		return {
			endsAt: endsAtDate && !isNaN(endsAtDate.getTime()) ? endsAtDate : null,
			now,
			timePerTable: Number.isNaN(minutes) ? null : minutes,
			workingJudges,
			unseenTeams
		};
	},

	setManualMode: async (userId: string, manualMode: boolean) => {
		return await prisma.user.update({
			where: { id: userId },
			data: { manualMode }
		});
	},

	setManualTables: async (judgeId: string, projectIds: string[]) => {
		return lockedTransaction(async (tx) => {
			await tx.manualAssignment.deleteMany({ where: { judgeId, projectId: { notIn: projectIds } } });
			await tx.manualAssignment.createMany({ data: projectIds.map((projectId) => ({ judgeId, projectId })), skipDuplicates: true });
			await tx.tableVisit.deleteMany({ where: { judgeId, status: 'assigned', projectId: { notIn: projectIds } } });
		});
	},

	manualOverview: async () => {
		const [projects, queues, visits] = await Promise.all([
			prisma.project.findMany({ where: { tableNumber: { not: null } }, select: { id: true, name: true, tableNumber: true } }),
			prisma.manualAssignment.findMany({ select: { judgeId: true, projectId: true } }),
			prisma.tableVisit.findMany({ where: { judge: { role: 'judge' } }, select: { judgeId: true, projectId: true, status: true } })
		]);
		projects.sort((a, b) => a.tableNumber!.localeCompare(b.tableNumber!, undefined, { numeric: true }));
		const byJudge = <T extends { judgeId: string }>(rows: T[]) => {
			const map: Record<string, T[]> = {};
			for (const row of rows) (map[row.judgeId] ??= []).push(row);
			return map;
		};
		return {
			projects,
			queues: Object.fromEntries(Object.entries(byJudge(queues)).map(([id, rows]) => [id, rows.map((r) => r.projectId)])),
			visits: Object.fromEntries(Object.entries(byJudge(visits)).map(([id, rows]) => [id, Object.fromEntries(rows.map((r) => [r.projectId, r.status]))]))
		};
	}
};
