import { describe, expect, it } from 'vitest';
import { alertMessage, confirmationMessage } from './messages';

const ref = { b: 'ea-1', s: 'a'.repeat(32), t: '00000000-0000-4000-8000-000000000000' };
// 14:00 UTC on a winter day is 14:00 in London.
const AT = '2026-12-24T14:00:00Z';

describe('confirmationMessage', () => {
	it('links to the confirm page with the subscription reference', () => {
		const message = confirmationMessage('Brighton Central', ref);
		expect(message.subject).toBe('Confirm alerts for Brighton Central');
		expect(message.text).toContain(
			`https://isitsafetoswim.com/alerts/confirm?b=ea-1&s=${ref.s}&t=${ref.t}`
		);
		expect(message.text).toContain('expires in 48 hours');
	});
});

describe('alertMessage', () => {
	it('says when a beach turned to No and links to its page', () => {
		const message = alertMessage('Brighton Central', 'brighton-central', 'no', 'no', AT, ref);
		expect(message.subject).toBe("Brighton Central: today's verdict is now No");
		expect(message.text).toContain('changed to No at 14:00 UK time.');
		expect(message.text).toContain('https://isitsafetoswim.com/swim/brighton-central');
		expect(message.text).toContain('water quality only');
	});

	it('names the new verdict when a No clears, without calling it safe', () => {
		const message = alertMessage('Brighton Central', 'brighton-central', 'cleared', 'yes', AT, ref);
		expect(message.subject).toBe('Brighton Central: now Yes, no longer No');
		expect(message.text).toContain('is no longer No. It changed to Yes at 14:00 UK time.');
		expect(message.text).not.toMatch(/\bsafe\b/i);
	});

	it('carries an unsubscribe link in the body and the header', () => {
		const message = alertMessage('X', 'x', 'no', 'no', AT, ref);
		const link = `https://isitsafetoswim.com/alerts/unsubscribe?b=ea-1&s=${ref.s}&t=${ref.t}`;
		expect(message.text).toContain(link);
		expect(message.headers?.['List-Unsubscribe']).toBe(`<${link}>`);
	});

	it('escapes the name in the HTML part', () => {
		const message = alertMessage('Rock & <Pool>', 'x', 'no', 'no', AT, ref);
		expect(message.html).toContain('Rock &amp; &lt;Pool&gt;');
		expect(message.html).not.toContain('<Pool>');
	});
});
