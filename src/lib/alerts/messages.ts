import type { Verdict } from '#lib/data/types.ts';
import { verdictLabel } from '#lib/map/colours.ts';
import { londonClock } from '#lib/util/time.ts';

export const SITE = 'https://isitsafetoswim.com';
export const FROM = { email: 'alerts@isitsafetoswim.com', name: 'Is it safe to swim?' };
export const REPLY_TO = 'hello@isitsafetoswim.com';

/** The three values every confirm and unsubscribe link carries. */
export interface SubscriptionRef {
	/** Location id. */
	b: string;
	/** Hash of the email address, the key within that location. */
	s: string;
	/** The secret that proves the link came from the email. */
	t: string;
}

export interface Message {
	subject: string;
	text: string;
	html: string;
	headers?: Record<string, string>;
}

const SAFETY =
	'This alert covers water quality only, not tides, currents or cold-water shock. Read the local signs before you go in.';

export function refLink(path: string, ref: SubscriptionRef): string {
	const query = new URLSearchParams({ b: ref.b, s: ref.s, t: ref.t });
	return `${SITE}${path}?${query}`;
}

function escapeHtml(value: string): string {
	return value
		.replaceAll('&', '&amp;')
		.replaceAll('<', '&lt;')
		.replaceAll('>', '&gt;')
		.replaceAll('"', '&quot;');
}

/**
 * One function lays out every email, so the plain-text part and the HTML part
 * can never say different things. Each paragraph is text with at most one link.
 */
function compose(paragraphs: Array<{ text: string; link?: { label: string; href: string } }>) {
	const text = paragraphs
		.map((p) => (p.link ? `${p.text}\n${p.link.label}: ${p.link.href}` : p.text))
		.join('\n\n');
	const html = paragraphs
		.map((p) => {
			const link = p.link
				? ` <a href="${escapeHtml(p.link.href)}">${escapeHtml(p.link.label)}</a>`
				: '';
			return `<p>${escapeHtml(p.text)}${link}</p>`;
		})
		.join('\n');
	return { text, html: `<div style="font-family:sans-serif;line-height:1.5">${html}</div>` };
}

export function confirmationMessage(name: string, ref: SubscriptionRef): Message {
	return {
		subject: `Confirm alerts for ${name}`,
		...compose([
			{
				text: `Someone, hopefully you, asked to be emailed when the water-quality verdict for ${name} turns to No, and again when it clears.`,
				link: { label: 'Confirm these alerts', href: refLink('/alerts/confirm', ref) }
			},
			{
				text:
					'If this was not you, ignore this email. Nothing will be sent and the request expires in 48 hours.'
			}
		])
	};
}

export function alertMessage(
	name: string,
	slug: string,
	kind: 'no' | 'cleared',
	verdict: Verdict,
	at: string,
	ref: SubscriptionRef
): Message {
	const unsubscribe = refLink('/alerts/unsubscribe', ref);
	const clock = londonClock(at);
	const when = clock ? ` at ${clock} UK time` : '';
	const label = verdictLabel(verdict);
	const lead =
		kind === 'no'
			? `Today's water-quality verdict for ${name} changed to No${when}.`
			: `Today's water-quality verdict for ${name} is no longer No. It changed to ${label}${when}.`;
	return {
		subject:
			kind === 'no' ? `${name}: today's verdict is now No` : `${name}: now ${label}, no longer No`,
		...compose([
			{
				text: `${lead} The page shows why and the latest data.`,
				link: { label: `Check ${name}`, href: `${SITE}/swim/${slug}` }
			},
			{ text: SAFETY },
			{
				text: `You are getting this because you asked to hear when ${name} turns to No or clears.`,
				link: { label: 'Stop these emails', href: unsubscribe }
			}
		]),
		// ponytail: link-only List-Unsubscribe, which opens the unsubscribe page.
		// RFC 8058 one-click (List-Unsubscribe-Post) needs a cross-site form POST
		// with no Origin header, which SvelteKit's CSRF guard rejects; add it with
		// a hand-rolled CSRF check in hooks if volume nears Gmail's bulk-sender
		// threshold of 5,000 a day.
		headers: { 'List-Unsubscribe': `<${unsubscribe}>` }
	};
}
