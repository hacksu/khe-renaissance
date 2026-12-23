import { describe, expect, test } from 'bun:test';
import { TRACK_FIT_MIN_RATINGS, trackPrizeEligibility, waivedTrackFitCutoffs } from './criteria';
import { applyFinalTieBreaks, finalTieSignature, overallPodium, tallyFinal, type FinalStanding } from './ranking';

const cutoffStandings = () => tallyFinal(['A', 'B', 'C', 'D', 'E', 'F'], [
	{ projectId: 'A', place: 1 }, { projectId: 'B', place: 2 }, { projectId: 'C', place: 3 },
	{ projectId: 'A', place: 1 }, { projectId: 'B', place: 2 }, { projectId: 'D', place: 3 }
]);

const resolution = (rows: FinalStanding[], order: string[], reason = 'Show of hands: D wins') =>
	order.map((projectId, index) => ({ projectId, position: index + 1, signature: finalTieSignature(rows), reason }));

const withNoResolution = (rows: FinalStanding[]) => rows.map((row) => ({ ...row, tieBreakReason: null }));

describe('recorded final tie-breaks', () => {
	test('signatures are deterministic and independent of input order', () => {
		const group = cutoffStandings().filter((row) => row.rank === 3);
		expect(finalTieSignature(group)).toBe(finalTieSignature(structuredClone(group)));
		expect(finalTieSignature(group)).toBe(finalTieSignature([...group].reverse()));
	});

	test('signatures bind the team identities and complete tally evidence', () => {
		const group = cutoffStandings().filter((row) => row.rank === 3);
		const signature = finalTieSignature(group);
		for (const changed of [
			group.slice(0, 1),
			group.map((row, index) => index === 0 ? { ...row, projectId: 'replacement' } : row),
			group.map((row) => ({ ...row, points: row.points + 1 })),
			group.map((row) => ({ ...row, places: [1, 0, 0] }))
		]) expect(finalTieSignature(changed)).not.toBe(signature);
	});

	test('leaves the original order and unresolved ties intact without records', () => {
		const rows = cutoffStandings();
		expect(applyFinalTieBreaks(rows, [])).toEqual(withNoResolution(rows));
	});

	test('resolves a third-place cutoff without moving untied teams or later ties', () => {
		const rows = cutoffStandings();
		const original = structuredClone(rows);
		const group = rows.filter((row) => row.rank === 3);
		const records = resolution(group, ['D', 'C']);
		const result = applyFinalTieBreaks(rows, records);
		expect(result.map((row) => row.projectId)).toEqual(['A', 'B', 'D', 'C', 'E', 'F']);
		expect(result.map((row) => row.rank)).toEqual([1, 2, 3, 4, 5, 5]);
		expect(result.slice(2, 4).map((row) => [row.tied, row.tieBreakReason])).toEqual([
			[false, 'Show of hands: D wins'], [false, 'Show of hands: D wins']
		]);
		expect(result.slice(0, 2)).toEqual(withNoResolution(rows.slice(0, 2)));
		expect(result.slice(4)).toEqual(withNoResolution(rows.slice(4)));
		expect(rows).toEqual(original);
		expect(result.find((row) => row.projectId === 'D')?.places).toEqual([0, 0, 1]);
		expect(overallPodium(rows).undecided).toEqual(['C', 'D']);
		expect(overallPodium(result)).toEqual({
			onPodium: [
				{ projectId: 'A', place: 1, tied: false },
				{ projectId: 'B', place: 2, tied: false },
				{ projectId: 'D', place: 3, tied: false }
			],
			undecided: []
		});
	});

	test('uses recorded positions rather than record arrival order', () => {
		const rows = cutoffStandings();
		const records = resolution(rows.filter((row) => row.rank === 3), ['D', 'C']).reverse();
		expect(applyFinalTieBreaks(rows, records).map((row) => row.projectId)).toEqual(['A', 'B', 'D', 'C', 'E', 'F']);
	});

	test('can resolve a whole tied group spanning every podium position', () => {
		const rows = tallyFinal(['A', 'B', 'C', 'D'], []);
		const result = applyFinalTieBreaks(rows, resolution(rows, ['D', 'B', 'A', 'C']));
		expect(result.map((row) => [row.projectId, row.rank, row.tied])).toEqual([
			['D', 1, false], ['B', 2, false], ['A', 3, false], ['C', 4, false]
		]);
	});

	for (const invalid of ['missing team', 'duplicate team', 'duplicate position', 'position gap', 'zero position', 'fractional position', 'stale signature', 'mixed signatures'] as const) {
		test(`ignores an entire resolution with ${invalid}`, () => {
			const rows = cutoffStandings();
			const records = resolution(rows.filter((row) => row.rank === 3), ['D', 'C']);
			switch (invalid) {
				case 'missing team': records.pop(); break;
				case 'duplicate team': records[1].projectId = records[0].projectId; break;
				case 'duplicate position': records[1].position = records[0].position; break;
				case 'position gap': records[1].position = 3; break;
				case 'zero position': records[0].position = 0; break;
				case 'fractional position': records[0].position = 0.5; break;
				case 'stale signature': for (const record of records) record.signature = 'old tally'; break;
				case 'mixed signatures': records[1].signature = 'old tally'; break;
			}
			expect(applyFinalTieBreaks(rows, records)).toEqual(withNoResolution(rows));
		});
	}

	test('rejects an extra duplicate record rather than silently selecting one', () => {
		const rows = cutoffStandings();
		const records = resolution(rows.filter((row) => row.rank === 3), ['D', 'C']);
		records.push({ ...records[0] });
		expect(applyFinalTieBreaks(rows, records)).toEqual(withNoResolution(rows));
	});

	test('cannot reorder untied teams even with a matching manufactured signature', () => {
		const rows = cutoffStandings();
		const records = resolution(rows.slice(0, 2), ['B', 'A']);
		expect(applyFinalTieBreaks(rows, records)).toEqual(withNoResolution(rows));
	});

	test('a prior resolution cannot break a changed tally', () => {
		const rows = cutoffStandings();
		const records = resolution(rows.filter((row) => row.rank === 3), ['D', 'C']);
		const changed = rows.map((row) => row.rank === 3 ? { ...row, points: 2, places: [0, 1, 0] } : row);
		expect(applyFinalTieBreaks(changed, records)).toEqual(withNoResolution(changed));
	});
});

type TrackCandidate = Parameters<typeof waivedTrackFitCutoffs>[0][number];
const candidate = (id: string, trackId: string | null, overrides: Partial<TrackCandidate> = {}): TrackCandidate => ({
	id, trackId, coreScore: 2, trackFitScore: 2, trackFitCount: 2, ...overrides
});

describe('track prize cutoff waivers', () => {
	test('requires two ratings even when the cutoff is waived', () => {
		expect(TRACK_FIT_MIN_RATINGS).toBe(2);
		for (const waived of [false, true]) {
			for (const count of [0, 1]) expect(trackPrizeEligibility('alpha', 5, count, waived)).toBe('pending');
			expect(trackPrizeEligibility('alpha', null, 2, waived)).toBe('pending');
			expect(trackPrizeEligibility(null, 5, 2, waived)).toBe('not-applicable');
		}
		expect(trackPrizeEligibility('alpha', 2.99, 2)).toBe('ineligible');
		expect(trackPrizeEligibility('alpha', 3, 2)).toBe('eligible');
		expect(trackPrizeEligibility('alpha', 1, 2, true)).toBe('eligible');
	});

	test('waives only the track whose ranked non-podium candidates all miss 3/5', () => {
		const rows = [
			candidate('alpha-low', 'alpha'),
			candidate('alpha-podium', 'alpha', { trackFitScore: 5 }),
			candidate('beta-low', 'beta'),
			candidate('beta-qualified', 'beta', { trackFitScore: 3 }),
			candidate('general', null)
		];
		expect([...waivedTrackFitCutoffs(rows, new Set(['alpha-podium']))]).toEqual(['alpha']);
		expect([...waivedTrackFitCutoffs(rows, new Set())]).toEqual([]);
	});

	test('unranked, insufficient, or missing evidence cannot prevent a waiver', () => {
		const rows = [
			candidate('ranked-low', 'alpha', { coreScore: 0 }),
			candidate('unranked-high', 'alpha', { coreScore: null, trackFitScore: 5 }),
			candidate('single-high', 'alpha', { trackFitCount: 1, trackFitScore: 5 }),
			candidate('missing', 'alpha', { trackFitScore: null })
		];
		const waived = waivedTrackFitCutoffs(rows, new Set());
		expect([...waived]).toEqual(['alpha']);
		expect(trackPrizeEligibility('alpha', 5, 1, waived.has('alpha'))).toBe('pending');
	});

	test('does not waive tracks with no ranked sufficiently-rated non-podium candidate', () => {
		const rows = [
			candidate('podium-only', 'alpha'),
			candidate('unranked-only', 'beta', { coreScore: null }),
			candidate('single-only', 'gamma', { trackFitCount: 1 }),
			candidate('unrated-only', 'delta', { trackFitScore: null }),
			candidate('general', null)
		];
		expect([...waivedTrackFitCutoffs(rows, new Set(['podium-only']))]).toEqual([]);
		expect([...waivedTrackFitCutoffs([], new Set())]).toEqual([]);
	});
});
