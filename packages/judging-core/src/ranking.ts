export type PairResult = { winner: string; loser: string };
export type Rating = { judgeId: string; projectId: string; key: string; score: number };
export type BradleyTerryFit = { scores: Map<string, number>; converged: boolean };

export const UNCOMPARED_SCORE = 0.5;

const SCORE_TOLERANCE = 1e-7;
export const sameScore = (a: number, b: number) => Math.abs(a - b) < SCORE_TOLERANCE;

export function finalistCutoff<T extends { coreScore: number | null }>(rows: T[], size: number) {
	const ranked = rows.filter((row) => row.coreScore !== null).sort((a, b) => b.coreScore! - a.coreScore!);
	const selected = ranked.slice(0, size);
	const next = ranked[size];
	const last = selected.at(-1);
	if (!next || !last || !sameScore(last.coreScore!, next.coreScore!)) return { selected, tied: [], cleanSizes: [] };
	const tied = ranked.filter((row) => sameScore(row.coreScore!, last.coreScore!));
	const before = ranked.indexOf(tied[0]);
	return { selected, tied, cleanSizes: [before, before + tied.length].filter((count) => count >= 2) };
}

const MAX_ITERATIONS = 100;
const GRADIENT_TOLERANCE = 1e-10;

const sigmoid = (x: number) => (x >= 0 ? 1 / (1 + Math.exp(-x)) : Math.exp(x) / (1 + Math.exp(x)));
const softplus = (x: number) => (x > 0 ? x + Math.log1p(Math.exp(-x)) : Math.log1p(Math.exp(x)));

function solveSymmetricPositive(matrix: Float64Array, rhs: Float64Array, n: number): Float64Array {
	const l = new Float64Array(n * n);
	for (let i = 0; i < n; i++) {
		for (let j = 0; j <= i; j++) {
			let sum = matrix[i * n + j];
			for (let k = 0; k < j; k++) sum -= l[i * n + k] * l[j * n + k];
			l[i * n + j] = i === j ? Math.sqrt(sum) : sum / l[j * n + j];
		}
	}
	const y = new Float64Array(n);
	for (let i = 0; i < n; i++) {
		let sum = rhs[i];
		for (let k = 0; k < i; k++) sum -= l[i * n + k] * y[k];
		y[i] = sum / l[i * n + i];
	}
	const x = new Float64Array(n);
	for (let i = n - 1; i >= 0; i--) {
		let sum = y[i];
		for (let k = i + 1; k < n; k++) sum -= l[k * n + i] * x[k];
		x[i] = sum / l[i * n + i];
	}
	return x;
}

export function bradleyTerryScores(results: PairResult[]): BradleyTerryFit {
	const ids = [...new Set(results.flatMap((r) => [r.winner, r.loser]))];
	const n = ids.length;
	const index = new Map(ids.map((id, i) => [id, i]));
	const counts = new Map<string, { w: number; l: number; count: number }>();
	for (const r of results) {
		const key = `${r.winner}\u0000${r.loser}`;
		const entry = counts.get(key) ?? { w: index.get(r.winner)!, l: index.get(r.loser)!, count: 0 };
		entry.count++;
		counts.set(key, entry);
	}
	const games = [...counts.values()];

	const logLikelihood = (theta: Float64Array) => {
		let total = 0;
		for (let i = 0; i < n; i++) total += theta[i] - 2 * softplus(theta[i]);
		for (const { w, l, count } of games) total -= count * softplus(theta[l] - theta[w]);
		return total;
	};

	let theta = new Float64Array(n);
	let converged = n === 0;
	for (let iteration = 0; iteration < MAX_ITERATIONS && !converged; iteration++) {
		const gradient = new Float64Array(n);
		const information = new Float64Array(n * n);
		for (let i = 0; i < n; i++) {
			const p = sigmoid(theta[i]);
			gradient[i] = 1 - 2 * p;
			information[i * n + i] = 2 * p * (1 - p);
		}
		for (const { w, l, count } of games) {
			const p = sigmoid(theta[w] - theta[l]);
			const weight = count * p * (1 - p);
			gradient[w] += count * (1 - p);
			gradient[l] -= count * (1 - p);
			information[w * n + w] += weight;
			information[l * n + l] += weight;
			information[w * n + l] -= weight;
			information[l * n + w] -= weight;
		}
		if (gradient.every((g) => Math.abs(g) <= GRADIENT_TOLERANCE)) {
			converged = true;
			break;
		}

		const step = solveSymmetricPositive(information, gradient, n);
		const slope = step.reduce((sum, s, i) => sum + s * gradient[i], 0);
		const current = logLikelihood(theta);
		const noise = 1e-12 * (1 + Math.abs(current));
		const acceptable = (candidate: Float64Array, scale: number) => {
			const value = logLikelihood(candidate);
			return value >= current + 1e-4 * scale * slope || value >= current - noise;
		};
		let scale = 1;
		let next = theta.map((t, i) => t + step[i]);
		while (scale > 1e-12 && !acceptable(next, scale)) {
			scale /= 2;
			next = theta.map((t, i) => t + scale * step[i]);
		}
		theta = next;
	}

	return { scores: new Map(ids.map((id, i) => [id, sigmoid(theta[i])])), converged };
}

type Total = { sum: number; count: number };

function addTo(totals: Map<string, Total>, id: string, value: number) {
	const t = totals.get(id) ?? { sum: 0, count: 0 };
	t.sum += value;
	t.count += 1;
	totals.set(id, t);
}

export function judgeAdjustedRatings(ratings: Rating[]): Map<string, Map<string, number>> {
	const keyTotals = new Map<string, Total>();
	for (const r of ratings) addTo(keyTotals, r.key, r.score);
	const keyMean = (key: string) => keyTotals.get(key)!.sum / keyTotals.get(key)!.count;

	const leniency = new Map<string, Total>();
	for (const r of ratings) addTo(leniency, r.judgeId, r.score - keyMean(r.key));

	const adjusted = new Map<string, Map<string, Total>>();
	for (const r of ratings) {
		const judge = leniency.get(r.judgeId)!;
		const byProject = adjusted.get(r.key) ?? new Map<string, Total>();
		addTo(byProject, r.projectId, r.score - judge.sum / judge.count);
		adjusted.set(r.key, byProject);
	}

	return new Map(
		[...adjusted].map(([key, byProject]) => [key, new Map([...byProject].map(([id, t]) => [id, t.sum / t.count]))])
	);
}

export type FinalVoteInput = { projectId: string; place: number };
export type FinalStanding = {
	projectId: string;
	points: number;
	places: number[];
	rank: number;
	tied: boolean;
};

export function tallyFinal(finalistIds: string[], votes: FinalVoteInput[], placesPerBallot = 3): FinalStanding[] {
	const rows = new Map(finalistIds.map((projectId) => [projectId, { projectId, points: 0, places: new Array(placesPerBallot).fill(0) as number[] }]));
	for (const vote of votes) {
		const row = rows.get(vote.projectId);
		if (!row || vote.place < 1 || vote.place > placesPerBallot) continue;
		row.points += placesPerBallot + 1 - vote.place;
		row.places[vote.place - 1]++;
	}
	const key = (row: { points: number; places: number[] }) => [row.points, ...row.places.slice(0, -1)];
	const compare = (a: { points: number; places: number[] }, b: { points: number; places: number[] }) => {
		const ka = key(a), kb = key(b);
		for (let i = 0; i < ka.length; i++) if (ka[i] !== kb[i]) return kb[i] - ka[i];
		return 0;
	};
	const order = finalistIds.map((id) => rows.get(id)!).sort(compare);
	return order.map((row) => {
		const tiedWith = order.filter((other) => compare(other, row) === 0);
		return { ...row, rank: order.indexOf(tiedWith[0]) + 1, tied: tiedWith.length > 1 };
	});
}

export function finalTieSignature(rows: FinalStanding[]): string {
	return JSON.stringify([...rows]
		.sort((a, b) => a.projectId.localeCompare(b.projectId))
		.map(({ projectId, points, places }) => [projectId, points, places]));
}

export function applyFinalTieBreaks(
	standings: FinalStanding[],
	resolutions: { projectId: string; position: number; signature: string; reason: string }[]
): (FinalStanding & { tieBreakReason: string | null })[] {
	const result = standings.map((row) => ({ ...row, tieBreakReason: null as string | null }));
	const ranks = new Set(standings.filter((row) => row.tied).map((row) => row.rank));
	for (const rank of ranks) {
		const group = result.filter((row) => row.rank === rank);
		const ids = new Set(group.map((row) => row.projectId));
		const recorded = resolutions.filter((row) => ids.has(row.projectId));
		const signature = finalTieSignature(group);
		if (recorded.length !== group.length || new Set(recorded.map((row) => row.projectId)).size !== group.length ||
			new Set(recorded.map((row) => row.position)).size !== group.length ||
			recorded.some((row) => row.signature !== signature || !Number.isInteger(row.position) ||
				row.position < 1 || row.position > group.length || !row.reason.trim())) continue;
		for (const row of group) {
			const resolution = recorded.find((entry) => entry.projectId === row.projectId)!;
			row.rank = rank + resolution.position - 1;
			row.tied = false;
			row.tieBreakReason = resolution.reason;
		}
	}
	return result.sort((a, b) => a.rank - b.rank);
}

export type PodiumPlace = { projectId: string; place: number; tied: boolean };

export function overallPodium(ranked: { projectId: string; rank: number }[], places = 3) {
	const onPodium: PodiumPlace[] = [];
	const undecided: string[] = [];
	for (const row of ranked) {
		const group = ranked.filter((other) => other.rank === row.rank);
		const lastPlace = row.rank + group.length - 1;
		if (lastPlace <= places) onPodium.push({ projectId: row.projectId, place: row.rank, tied: group.length > 1 });
		else if (row.rank <= places) undecided.push(row.projectId);
	}
	return { onPodium, undecided };
}
