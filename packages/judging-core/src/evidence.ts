export const MIN_JUDGES_PER_TEAM = 2;

export type JudgeComparison = { judgeId: string; projectAId: string; projectBId: string };

export function comparisonEvidence(comparisons: JudgeComparison[]) {
	const judges = new Map<string, Set<string>>();
	const parent = new Map<string, string>();
	const find = (id: string): string => {
		let root = id;
		while (parent.get(root) !== root) root = parent.get(root)!;
		while (parent.get(id) !== root) {
			const next = parent.get(id)!;
			parent.set(id, root);
			id = next;
		}
		return root;
	};

	for (const { judgeId, projectAId, projectBId } of comparisons) {
		for (const id of [projectAId, projectBId]) {
			if (!parent.has(id)) {
				parent.set(id, id);
				judges.set(id, new Set());
			}
			judges.get(id)!.add(judgeId);
		}
		parent.set(find(projectAId), find(projectBId));
	}

	const members = new Map<string, string[]>();
	for (const id of parent.keys()) {
		const root = find(id);
		const group = members.get(root);
		if (group) group.push(id);
		else members.set(root, [id]);
	}
	const groupOf = new Map<string, number>();
	[...members.values()]
		.sort((a, b) => b.length - a.length)
		.forEach((group, index) => group.forEach((id) => groupOf.set(id, index + 1)));

	return {
		judgeCount: (projectId: string) => judges.get(projectId)?.size ?? 0,
		group: (projectId: string) => groupOf.get(projectId) ?? null
	};
}

export type EvidenceRow = {
	id: string;
	name: string;
	tableNumber: string | null;
	coreScore: number | null;
	judgeCount: number;
	comparisonGroup: number | null;
};

export function rankingEvidence<Row extends EvidenceRow>(rows: Row[]) {
	const compared = rows.filter((row) => row.comparisonGroup !== null);
	const groups: Row[][] = [];
	for (const row of compared) (groups[row.comparisonGroup! - 1] ??= []).push(row);
	return {
		started: compared.length > 0,
		tooFewJudges: compared.filter((row) => row.judgeCount < MIN_JUDGES_PER_TEAM),
		groups: groups.length > 1 ? groups : [],
		notCompared: rows.filter((row) => row.comparisonGroup === null && row.tableNumber !== null)
	};
}

export type RankingEvidence<Row extends EvidenceRow = EvidenceRow> = ReturnType<typeof rankingEvidence<Row>>;

export const evidenceIsSolid = (evidence: RankingEvidence) =>
	evidence.started && evidence.tooFewJudges.length + evidence.groups.length + evidence.notCompared.length === 0;

export function finalistCautions(rows: EvidenceRow[], size: number): string[] {
	const evidence = rankingEvidence(rows);
	const finalists = rows
		.filter((row) => row.coreScore !== null)
		.sort((a, b) => b.coreScore! - a.coreScore!)
		.slice(0, size);
	const weak = finalists.filter((row) => row.judgeCount < MIN_JUDGES_PER_TEAM);
	const cautions: string[] = [];
	if (weak.length > 0) {
		cautions.push(`Fewer than ${MIN_JUDGES_PER_TEAM} judges compared: ${weak.map((row) => row.name).join(', ')}.`);
	}
	if (evidence.groups.length > 1) {
		cautions.push(`The teams form ${evidence.groups.length} separate groups that no judge has compared with each other, so the order between groups is a guess.`);
	}
	if (evidence.notCompared.length > 0) {
		cautions.push(`${evidence.notCompared.length} ${evidence.notCompared.length === 1 ? 'team has' : 'teams have'} no comparisons and cannot be ${evidence.notCompared.length === 1 ? 'a finalist' : 'finalists'}.`);
	}
	return cautions;
}
