import { describe, expect, test } from 'bun:test';
import { parseTableList } from './tables';

describe('table list parsing', () => {
	test('accepts commas, spaces, ranges and mixed-case labels', () => {
		expect(parseTableList('4, 7  12-14,a3')).toEqual({ listed: ['4', '7', 'A3'], ranged: ['12', '13', '14'], invalid: [] });
	});

	test('keeps a table typed directly out of the range list so it is checked strictly', () => {
		expect(parseTableList('5, 3-6')).toEqual({ listed: ['5'], ranged: ['3', '4', '6'], invalid: [] });
	});

	test('rejects backwards, huge and malformed ranges', () => {
		expect(parseTableList('9-3, 1-1000, 4-, a-b').invalid).toEqual(['9-3', '1-1000', '4-', 'a-b']);
	});
});
