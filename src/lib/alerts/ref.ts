import { getLocationById } from '#lib/data/locations.ts';
import type { SubscriptionRef } from './messages.ts';

/**
 * Loose on purpose, with one exception: none of the characters that let a
 * display name or a second address ride along (`"x"<victim@example.com>`),
 * which would also give one mailbox endless distinct hashes to dodge the
 * per-address cap with. The confirmation email is the real test of an address.
 */
const EMAIL = /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[^\s@<>()[\]\\,;:"]+$/;

/**
 * The rate-limit key for a client. An IPv6 user is handed a whole /64, so
 * keying on the full address would let one machine rotate through billions.
 */
export function clientKey(ip: string): string {
	if (!ip.includes(':')) return ip;
	// Addresses arrive compressed ("2001:db8::1"), so expand the "::" before
	// taking the first four groups, or host bits would land in the key.
	const [head, tail] = ip.split('::');
	const left = head ? head.split(':') : [];
	const right = tail ? tail.split(':') : [];
	const groups =
		tail === undefined
			? left
			: [...left, ...Array(8 - left.length - right.length).fill('0'), ...right];
	return groups.slice(0, 4).join(':');
}

export function normaliseEmail(raw: unknown): string | null {
	if (typeof raw !== 'string') return null;
	const email = raw.trim().toLowerCase();
	return email.length <= 254 && EMAIL.test(email) ? email : null;
}

/** The key for one address within a location. Not a secret: the token is. */
export async function emailHash(email: string): Promise<string> {
	const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(email));
	return [...new Uint8Array(digest)]
		.slice(0, 16)
		.map((byte) => byte.toString(16).padStart(2, '0'))
		.join('');
}

const HASH = /^[0-9a-f]{32}$/;
const TOKEN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * Read a confirm or unsubscribe link back. Every part arrives from a URL, so
 * each is checked before it reaches a KV key: the location must be in the
 * catalogue and the other two must have the exact shape we issue.
 */
export function parseRef(params: URLSearchParams | FormData): SubscriptionRef | null {
	const b = params.get('b');
	const s = params.get('s');
	const t = params.get('t');
	if (typeof b !== 'string' || typeof s !== 'string' || typeof t !== 'string') return null;
	if (!getLocationById(b) || !HASH.test(s) || !TOKEN.test(t)) return null;
	return { b, s, t };
}
