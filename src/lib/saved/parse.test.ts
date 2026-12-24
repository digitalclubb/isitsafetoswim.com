import { describe, expect, it } from 'vitest';
import { parseSaved } from './parse';

describe('parseSaved', () => {
	it('reads a stored list', () => {
		expect(parseSaved('["ea-1","nrw-2"]')).toEqual(['ea-1', 'nrw-2']);
	});

	it('treats nothing stored as an empty list', () => {
		expect(parseSaved(null)).toEqual([]);
		expect(parseSaved('')).toEqual([]);
	});

	it('survives corrupt or foreign values', () => {
		expect(parseSaved('{not json')).toEqual([]);
		expect(parseSaved('{"ids":["ea-1"]}')).toEqual([]);
		expect(parseSaved('["ea-1",3,null,"ea-1"]')).toEqual(['ea-1']);
	});
});
