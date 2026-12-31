import { describe, expect, test } from 'bun:test';
import { comparisonEvidence, evidenceIsSolid, finalistCautions, rankingEvidence, type EvidenceRow, type JudgeComparison } from './evidence';

const compare = (judgeId: string, ...route: string[]): JudgeComparison[] =>
	route.slice(1).map((projectBId, i) => ({ judgeId, projectAId: route[i], projectBId }));

const rowsFor = (ids: string[], comparisons: JudgeComparison[], overrides: Partial<EvidenceRow> = {}): EvidenceRow[] => {
	const evidence = comparisonEvidence(comparisons);
	return ids.map((id, i) => ({
		id, name: `Team ${id}`, tableNumber: String(i + 1),
		coreScore: evidence.group(id) === null ? null : ids.length - i,
		judgeCount: evidence.judgeCount(id), comparisonGroup: evidence.group(id), ...overrides
	}));
};

describe('comparison evidence', () => {
	test('counts different judges, not repeat comparisons by one judge', () => {
		const evidence = comparisonEvidence([...compare('j1', 'A', 'B', 'C'), ...compare('j2', 'B', 'C')]);
		expect(['A', 'B', 'C', 'D'].map(evidence.judgeCount)).toEqual([1, 2, 2, 0]);
	});

	test('one shared team joins two judges into a single group', () => {
		const evidence = comparisonEvidence([...compare('j1', 'A', 'B', 'C'), ...compare('j2', 'C', 'D', 'E')]);
		expect(new Set(['A', 'B', 'C', 'D', 'E'].map(evidence.group))).toEqual(new Set([1]));
	});

	test('judges who never share a team leave separate groups, largest first', () => {
		const evidence = comparisonEvidence([...compare('j1', 'X', 'Y'), ...compare('j2', 'A', 'B', 'C'), ...compare('j3', 'P', 'Q')]);
		expect(['A', 'B', 'C'].map(evidence.group)).toEqual([1, 1, 1]);
		expect(new Set(['X', 'P'].map(evidence.group))).toEqual(new Set([2, 3]));
		expect(evidence.group('X')).toBe(evidence.group('Y'));
		expect(evidence.group('unseen')).toBeNull();
	});

	test('handles a very long chain without overflowing', () => {
		const route = Array.from({ length: 20_000 }, (_, i) => `p${i}`);
		const evidence = comparisonEvidence(compare('j1', ...route));
		expect(evidence.group('p0')).toBe(1);
		expect(evidence.group('p19999')).toBe(1);
	});
});

describe('ranking evidence', () => {
	test('stays quiet before any comparison and is not called solid', () => {
		const evidence = rankingEvidence(rowsFor(['A', 'B'], []));
		expect(evidence.started).toBe(false);
		expect(evidenceIsSolid(evidence)).toBe(false);
		expect(rankingEvidence([]).started).toBe(false);
	});

	test('is solid when two judges cover every table in one connected group', () => {
		const comparisons = [...compare('j1', 'A', 'B', 'C'), ...compare('j2', 'C', 'A', 'B')];
		const rows = rowsFor(['A', 'B', 'C'], comparisons);
		expect(evidenceIsSolid(rankingEvidence(rows))).toBe(true);
		expect(finalistCautions(rows, 3)).toEqual([]);
	});

	test('reports thin teams, split groups and tables nobody compared', () => {
		const comparisons = [...compare('j1', 'A', 'B', 'C'), ...compare('j2', 'A', 'B', 'C'), ...compare('j3', 'X', 'Y')];
		const evidence = rankingEvidence(rowsFor(['A', 'B', 'C', 'X', 'Y', 'Z'], comparisons));
		expect(evidence.tooFewJudges.map((row) => row.id)).toEqual(['X', 'Y']);
		expect(evidence.groups.map((group) => group.map((row) => row.id))).toEqual([['A', 'B', 'C'], ['X', 'Y']]);
		expect(evidence.notCompared.map((row) => row.id)).toEqual(['Z']);
	});

	test('a team without a table is not reported as missed', () => {
		const rows = [...rowsFor(['A', 'B'], compare('j1', 'A', 'B')), ...rowsFor(['Z'], [], { tableNumber: null })];
		expect(rankingEvidence(rows).notCompared).toEqual([]);
	});
});

describe('cautions before locking finalists', () => {
	const comparisons = [...compare('j1', 'A', 'B', 'C', 'D'), ...compare('j2', 'A', 'B')];

	test('names only thin teams that would become finalists', () => {
		const rows = rowsFor(['A', 'B', 'C', 'D'], comparisons);
		expect(finalistCautions(rows, 2)).toEqual([]);
		expect(finalistCautions(rows, 3)).toEqual(['Fewer than 2 judges compared: Team C.']);
	});

	test('mentions split groups and missed teams whatever the cutoff', () => {
		const rows = rowsFor(['A', 'B', 'X', 'Y', 'Z'], [...compare('j1', 'A', 'B'), ...compare('j2', 'A', 'B'), ...compare('j3', 'X', 'Y')]);
		const cautions = finalistCautions(rows, 2);
		expect(cautions).toHaveLength(2);
		expect(cautions[0]).toContain('2 separate groups');
		expect(cautions[1]).toBe('1 team has no comparisons and cannot be a finalist.');
	});
});
