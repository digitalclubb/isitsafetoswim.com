import { describe, expect, it } from 'vitest';
import { getAllLocations } from '#lib/data/locations.ts';
import { clientKey, emailHash, normaliseEmail, parseRef } from './ref';

const id = getAllLocations()[0].id;
const s = 'a'.repeat(32);
const t = '00000000-0000-4000-8000-000000000000';

describe('normaliseEmail', () => {
	it('trims and lowercases a plausible address', () => {
		expect(normaliseEmail('  Someone@Example.COM ')).toBe('someone@example.com');
	});

	it('rejects anything that is not one', () => {
		for (const raw of ['', 'nobody', 'a@b', 'a b@c.com', 'a@@b.com', null, 42]) {
			expect(normaliseEmail(raw)).toBeNull();
		}
		expect(normaliseEmail(`${'a'.repeat(250)}@b.com`)).toBeNull();
	});

	it('rejects a display name or a second address riding along', () => {
		for (const raw of [
			'"x"<victim@example.com>',
			'x<victim@example.com>',
			'victim@example.com,other@example.com',
			'victim@example.com;x',
			'(c)victim@example.com'
		]) {
			expect(normaliseEmail(raw)).toBeNull();
		}
	});
});

describe('emailHash', () => {
	it('is stable and 32 hex characters', async () => {
		const hash = await emailHash('someone@example.com');
		expect(hash).toMatch(/^[0-9a-f]{32}$/);
		expect(await emailHash('someone@example.com')).toBe(hash);
		expect(await emailHash('other@example.com')).not.toBe(hash);
	});
});

describe('parseRef', () => {
	it('accepts the shape we issue', () => {
		expect(parseRef(new URLSearchParams({ b: id, s, t }))).toEqual({ b: id, s, t });
	});

	it('rejects an unknown location or a malformed part', () => {
		expect(parseRef(new URLSearchParams({ b: 'nope', s, t }))).toBeNull();
		expect(parseRef(new URLSearchParams({ b: id, s: 'xyz', t }))).toBeNull();
		expect(parseRef(new URLSearchParams({ b: id, s, t: 'not-a-token' }))).toBeNull();
		expect(parseRef(new URLSearchParams({ b: id, s }))).toBeNull();
	});
});

describe('clientKey', () => {
	it('keeps an IPv4 address whole and cuts IPv6 to its /64', () => {
		expect(clientKey('203.0.113.7')).toBe('203.0.113.7');
		expect(clientKey('2001:db8:1:2:aaaa:bbbb:cccc:dddd')).toBe('2001:db8:1:2');
		expect(clientKey('2001:db8::1:2:3:4')).toBe('2001:db8:0:0');
		expect(clientKey('2001:db8:5:6::7')).toBe('2001:db8:5:6');
		expect(clientKey('2001:db8::1')).toBe('2001:db8:0:0');
	});
});
