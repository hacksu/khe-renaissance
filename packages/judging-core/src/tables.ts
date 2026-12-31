export const normalizeTableNumber = (tableNumber: string | null | undefined) =>
	tableNumber?.trim().toUpperCase() || null;

const MAX_RANGE = 500;

export function parseTableList(input: string) {
	const listed: string[] = [];
	const ranged: string[] = [];
	const invalid: string[] = [];
	for (const token of input.split(/[,\s]+/).filter(Boolean)) {
		const range = token.match(/^(\d+)-(\d+)$/);
		if (range) {
			const [from, to] = [Number(range[1]), Number(range[2])];
			if (from > to || to - from >= MAX_RANGE) invalid.push(token);
			else for (let n = from; n <= to; n++) ranged.push(String(n));
		} else if (token.includes('-')) {
			invalid.push(token);
		} else {
			listed.push(normalizeTableNumber(token)!);
		}
	}
	return { listed: [...new Set(listed)], ranged: [...new Set(ranged)].filter((t) => !listed.includes(t)), invalid };
}
