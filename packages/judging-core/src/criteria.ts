export const QUALITY_CRITERIA = [
	{ slug: 'technicality', name: 'Tech', order: 1 },
	{ slug: 'creativity', name: 'Creativity', order: 2 },
	{ slug: 'mostLearned', name: 'Learned', order: 3 },
	{ slug: 'overall', name: 'Vibe', order: 4 }
];

export const QUALITY_SLUGS = QUALITY_CRITERIA.map((criterion) => criterion.slug);
export const TRACK_FIT_THRESHOLD = 3;
export const TRACK_FIT_MIN_RATINGS = 2;

export function trackPrizeEligibility(trackId: string | null, average: number | null, count: number, cutoffWaived = false) {
	if (trackId === null) return 'not-applicable' as const;
	if (average === null || count < TRACK_FIT_MIN_RATINGS) return 'pending' as const;
	return cutoffWaived || average >= TRACK_FIT_THRESHOLD ? 'eligible' as const : 'ineligible' as const;
}

export function waivedTrackFitCutoffs(
	projects: { id: string; trackId: string | null; coreScore: number | null; trackFitScore: number | null; trackFitCount: number }[],
	excludedIds: ReadonlySet<string>
) {
	const candidates = new Set<string>();
	const qualified = new Set<string>();
	for (const project of projects) {
		if (project.trackId === null || project.coreScore === null || excludedIds.has(project.id) ||
			project.trackFitScore === null || project.trackFitCount < TRACK_FIT_MIN_RATINGS) continue;
		candidates.add(project.trackId);
		if (project.trackFitScore >= TRACK_FIT_THRESHOLD) qualified.add(project.trackId);
	}
	return new Set([...candidates].filter((trackId) => !qualified.has(trackId)));
}

export type ComparisonWinner = 'A' | 'B';

export function canonicalComparison(
	criterionIds: string[],
	results: { criterionId: string; winner: string }[]
): { criterionId: string; winner: ComparisonWinner }[] | null {
	if (results.length !== criterionIds.length) return null;
	const expected = new Set(criterionIds);
	const seen = new Set<string>();
	for (const { criterionId, winner } of results) {
		if (!expected.has(criterionId) || seen.has(criterionId) || (winner !== 'A' && winner !== 'B')) return null;
		seen.add(criterionId);
	}
	return results.map(({ criterionId, winner }) => ({ criterionId, winner: winner as ComparisonWinner }));
}
