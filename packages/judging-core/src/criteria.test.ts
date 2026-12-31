import { describe, expect, test } from 'bun:test';
import { canonicalComparison, trackPrizeEligibility } from './criteria';

describe('track prize eligibility', () => {
	test('requires two ratings before a tracked team can qualify, even with a waived cutoff', () => {
		expect(trackPrizeEligibility('healthcare', null, 0)).toBe('pending');
		expect(trackPrizeEligibility('healthcare', 5, 1)).toBe('pending');
		expect(trackPrizeEligibility('healthcare', 5, 1, true)).toBe('pending');
	});

	test('uses the unrounded average at the inclusive cutoff', () => {
		expect(trackPrizeEligibility('healthcare', 2.999, 2)).toBe('ineligible');
		expect(trackPrizeEligibility('healthcare', 3, 2)).toBe('eligible');
		expect(trackPrizeEligibility('healthcare', 5, 2)).toBe('eligible');
	});

	test('does not qualify a General team even if old ratings exist', () => {
		expect(trackPrizeEligibility(null, 5, 2, true)).toBe('not-applicable');
		expect(trackPrizeEligibility(null, null, 0)).toBe('not-applicable');
	});
});

describe('comparison ballots', () => {
	const criteria = ['tech', 'creativity', 'learned', 'vibe'];
	const full = criteria.map((criterionId) => ({ criterionId, winner: 'A' }));

	test('accepts exactly one A or B per quality criterion', () => {
		expect(canonicalComparison(criteria, full)).toEqual(full as { criterionId: string; winner: 'A' }[]);
	});

	test('rejects duplicates, unknown or missing criteria, and opt-outs', () => {
		expect(canonicalComparison(criteria, [...full.slice(0, 3), { criterionId: 'tech', winner: 'B' }])).toBeNull();
		expect(canonicalComparison(criteria, [...full.slice(0, 3), { criterionId: 'hardware', winner: 'A' }])).toBeNull();
		expect(canonicalComparison(criteria, full.slice(0, 3))).toBeNull();
		expect(canonicalComparison(criteria, [...full.slice(0, 3), { criterionId: 'vibe', winner: 'OPT_OUT_A' }])).toBeNull();
	});
});
