import { describe, expect, test } from 'bun:test';
import { bradleyTerryScores, finalistCutoff, overallPodium, sameScore, tallyFinal, type PairResult } from './ranking';

const repeat = (winner: string, loser: string, times: number): PairResult[] =>
	Array.from({ length: times }, () => ({ winner, loser }));

function qualityTotals(criteria: PairResult[][]) {
	const totals = new Map<string, number>();
	for (const results of criteria) {
		const fit = bradleyTerryScores(results);
		expect(fit.converged).toBe(true);
		for (const [id, score] of fit.scores) totals.set(id, (totals.get(id) ?? 0) + score);
	}
	return totals;
}

function referenceScores(results: PairResult[], iterations = 200_000) {
	const ids = [...new Set(results.flatMap((r) => [r.winner, r.loser]))];
	const index = new Map(ids.map((id, i) => [id, i]));
	const wins = ids.map(() => 1);
	for (const r of results) wins[index.get(r.winner)!]++;
	let strength = ids.map(() => 1);
	for (let k = 0; k < iterations; k++) {
		const denominator = strength.map((s) => 2 / (s + 1));
		for (const r of results) {
			const w = index.get(r.winner)!, l = index.get(r.loser)!;
			const share = 1 / (strength[w] + strength[l]);
			denominator[w] += share;
			denominator[l] += share;
		}
		strength = wins.map((n, i) => n / denominator[i]);
	}
	return new Map(ids.map((id, i) => [id, strength[i] / (strength[i] + 1)]));
}

describe('quality ranking', () => {
	test('additional wins never push a team below its rival', () => {
		const creativity = repeat('B', 'A', 98);
		const even = [...repeat('A', 'B', 50), ...repeat('B', 'A', 50)];
		const before = qualityTotals([repeat('A', 'B', 100), creativity, even, even]);
		const after = qualityTotals([repeat('A', 'B', 200), creativity, even, even]);
		expect(before.get('A')!).toBeGreaterThan(before.get('B')!);
		expect(after.get('A')!).toBeGreaterThan(after.get('B')!);
		expect(after.get('A')! - after.get('B')!).toBeGreaterThan(before.get('A')! - before.get('B')!);
	});

	test('matches a long-run reference fit on a 200-vote tournament', () => {
		let seed = 42;
		const random = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
		const ids = Array.from({ length: 12 }, (_, i) => `p${i}`);
		const results: PairResult[] = [];
		for (let k = 0; k < 200; k++) {
			const a = ids[Math.floor(random() * ids.length)];
			let b = ids[Math.floor(random() * ids.length)];
			while (b === a) b = ids[Math.floor(random() * ids.length)];
			const aStronger = ids.indexOf(a) < ids.indexOf(b);
			results.push(random() < (aStronger ? 0.7 : 0.3) ? { winner: a, loser: b } : { winner: b, loser: a });
		}
		const fit = bradleyTerryScores(results);
		const reference = referenceScores(results);
		expect(fit.converged).toBe(true);
		for (const [id, score] of reference) expect(fit.scores.get(id)!).toBeCloseTo(score, 8);
	});

	test('two teams with mirrored results get scores that sum to one', () => {
		const fit = bradleyTerryScores([...repeat('A', 'B', 7), ...repeat('B', 'A', 3)]);
		expect(fit.scores.get('A')! + fit.scores.get('B')!).toBeCloseTo(1, 12);
		expect(fit.scores.get('A')!).toBeGreaterThan(fit.scores.get('B')!);
	});

	test('settles when the last improvement is below rounding noise', () => {
		const pairs = [['p5', 'p6'], ['p2', 'p12'], ['p3', 'p4'], ['p11', 'p1'], ['p11', 'p9'], ['p8', 'p7'], ['p6', 'p10'], ['p6', 'p12'], ['p5', 'p4'], ['p2', 'p1'],
			['p11', 'p3'], ['p8', 'p9'], ['p12', 'p10'], ['p6', 'p7'], ['p5', 'p8'], ['p2', 'p4'], ['p3', 'p10'], ['p1', 'p9'], ['p10', 'p15']];
		const results = pairs.map(([winner, loser]) => ({ winner, loser }));
		const fit = bradleyTerryScores(results);
		expect(fit.converged).toBe(true);
		for (const [id, score] of referenceScores(results)) expect(fit.scores.get(id)!).toBeCloseTo(score, 8);
	});
});

describe('finalist cutoff', () => {
	const rows = (...scores: (number | null)[]) => scores.map((coreScore, i) => ({ id: String.fromCharCode(65 + i), coreScore }));

	test('takes the best scores and skips unranked teams', () => {
		const cutoff = finalistCutoff(rows(1, null, 3, 2), 2);
		expect(cutoff.selected.map((row) => row.id)).toEqual(['C', 'D']);
		expect(cutoff.tied).toEqual([]);
	});

	test('refuses to split a tie and offers the nearest sizes that do not', () => {
		const cutoff = finalistCutoff(rows(4, 3, 2, 2 + 1e-12, 2, 1), 4);
		expect(cutoff.tied.map((row) => row.id).sort()).toEqual(['C', 'D', 'E']);
		expect(cutoff.cleanSizes).toEqual([2, 5]);
		expect(finalistCutoff(rows(2, 2, 2), 2).cleanSizes).toEqual([3]);
	});

	test('a tie entirely inside or outside the final is no problem', () => {
		expect(finalistCutoff(rows(3, 3, 2, 1, 1), 2).tied).toEqual([]);
		expect(finalistCutoff(rows(3, 2, 1, 1), 2).tied).toEqual([]);
		expect(finalistCutoff(rows(2, 2), 8).tied).toEqual([]);
	});

	test('mirrored records fit to the same score', () => {
		const { scores } = bradleyTerryScores([...repeat('A', 'B', 1), ...repeat('C', 'D', 1)]);
		expect(sameScore(scores.get('A')!, scores.get('C')!)).toBe(true);
		expect(sameScore(scores.get('A')!, scores.get('B')!)).toBe(false);
	});
});

describe('final tally', () => {
	test('breaks equal points by first-place picks', () => {
		const standings = tallyFinal(['A', 'B', 'C', 'D'], [
			{ projectId: 'B', place: 1 }, { projectId: 'C', place: 2 }, { projectId: 'A', place: 3 },
			{ projectId: 'B', place: 1 }, { projectId: 'A', place: 2 }, { projectId: 'C', place: 3 },
			{ projectId: 'C', place: 1 }, { projectId: 'D', place: 2 }, { projectId: 'A', place: 3 }
		]);
		expect(standings.map((s) => [s.projectId, s.points, s.rank, s.tied])).toEqual([
			['B', 6, 1, false],
			['C', 6, 2, false],
			['A', 4, 3, false],
			['D', 2, 4, false]
		]);
	});

	test('then breaks equal points and firsts by second-place picks', () => {
		const ballot = (first: string, second: string, third: string) => [
			{ projectId: first, place: 1 }, { projectId: second, place: 2 }, { projectId: third, place: 3 }
		];
		const standings = tallyFinal(['X', 'Y', 'Z', 'W'], [
			...ballot('X', 'Z', 'Y'), ...ballot('Y', 'X', 'Z'), ...ballot('Z', 'W', 'Y'),
			...ballot('W', 'Z', 'X'), ...ballot('W', 'Z', 'Y')
		]);
		expect(standings.map((s) => [s.projectId, s.points, s.rank])).toEqual([
			['Z', 10, 1], ['W', 8, 2], ['X', 6, 3], ['Y', 6, 4]
		]);
	});

	test('flags teams that stay level after every tie-break', () => {
		const standings = tallyFinal(['A', 'B', 'C'], [
			{ projectId: 'A', place: 1 }, { projectId: 'B', place: 2 }, { projectId: 'C', place: 3 },
			{ projectId: 'B', place: 1 }, { projectId: 'A', place: 2 }, { projectId: 'C', place: 3 }
		]);
		expect(standings.map((s) => [s.projectId, s.rank, s.tied])).toEqual([
			['A', 1, true],
			['B', 1, true],
			['C', 3, false]
		]);
	});
});

describe('overall podium for track exclusion', () => {
	test('a tie inside the top 3 keeps every tied team on the podium', () => {
		const podium = overallPodium([
			{ projectId: 'A', rank: 1 }, { projectId: 'B', rank: 1 }, { projectId: 'C', rank: 3 }, { projectId: 'D', rank: 4 }
		]);
		expect(podium.onPodium.map((p) => [p.projectId, p.place, p.tied])).toEqual([['A', 1, true], ['B', 1, true], ['C', 3, false]]);
		expect(podium.undecided).toEqual([]);
	});

	test('a tie across 3rd and 4th leaves those teams undecided', () => {
		const podium = overallPodium([
			{ projectId: 'A', rank: 1 }, { projectId: 'B', rank: 2 }, { projectId: 'C', rank: 3 }, { projectId: 'D', rank: 3 }, { projectId: 'E', rank: 5 }
		]);
		expect(podium.onPodium.map((p) => p.projectId)).toEqual(['A', 'B']);
		expect(podium.undecided).toEqual(['C', 'D']);
	});
});
