import { describe, expect, it } from 'vitest';
import { parseRange } from './range.ts';

describe('parseRange', () => {
	it('reads a closed, open and suffix range', () => {
		expect(parseRange('bytes=0-99', 1000)).toEqual({ start: 0, end: 99 });
		expect(parseRange('bytes=900-', 1000)).toEqual({ start: 900, end: 999 });
		expect(parseRange('bytes=-100', 1000)).toEqual({ start: 900, end: 999 });
	});

	it('clamps an end past the file', () => {
		expect(parseRange('bytes=990-5000', 1000)).toEqual({ start: 990, end: 999 });
	});

	it('refuses a range outside the file', () => {
		expect(parseRange('bytes=1000-1001', 1000)).toBe('unsatisfiable');
		expect(parseRange('bytes=50-10', 1000)).toBe('unsatisfiable');
		expect(parseRange('bytes=-0', 1000)).toBe('unsatisfiable');
	});

	it('ignores what it does not parse', () => {
		expect(parseRange(null, 1000)).toBeNull();
		expect(parseRange('bytes=0-1,5-9', 1000)).toBeNull();
		expect(parseRange('items=0-1', 1000)).toBeNull();
	});
});
