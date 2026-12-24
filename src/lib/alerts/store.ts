import { env } from 'cloudflare:workers';
import type { Message, SubscriptionRef } from './messages.ts';
import { FROM, REPLY_TO } from './messages.ts';
import type { AlertState } from './transitions.ts';

/**
 * One KV key per address per bathing water, `sub:{locationId}:{emailHash}`,
 * with the subscription in the key's metadata so listing a beach's
 * subscribers is one call rather than one read each. Nothing else about the
 * reader is stored.
 */
export interface Subscription {
	email: string;
	token: string;
	confirmed: boolean;
	/** When the confirmation email went, in ms. */
	sentAt: number;
}

/** An unconfirmed sign-up deletes itself after this long. */
export const PENDING_TTL_S = 48 * 60 * 60;
const STATE_KEY = 'state';

const keyOf = (b: string, s: string) => `sub:${b}:${s}`;

export async function readSubscription(b: string, s: string): Promise<Subscription | null> {
	const { metadata } = await env.ALERTS_KV.getWithMetadata<Subscription>(keyOf(b, s));
	return metadata;
}

export async function writeSubscription(b: string, s: string, sub: Subscription): Promise<void> {
	await env.ALERTS_KV.put(keyOf(b, s), '', {
		metadata: sub,
		...(sub.confirmed ? {} : { expirationTtl: PENDING_TTL_S })
	});
}

export const deleteSubscription = (b: string, s: string) => env.ALERTS_KV.delete(keyOf(b, s));

/** The subscription a link points at, only if its token matches. */
export async function readByRef(ref: SubscriptionRef): Promise<Subscription | null> {
	const sub = await readSubscription(ref.b, ref.s);
	return sub && sub.token === ref.t ? sub : null;
}

export async function confirmedSubscribers(
	locationId: string
): Promise<Array<Subscription & { s: string }>> {
	const prefix = `sub:${locationId}:`;
	const out: Array<Subscription & { s: string }> = [];
	let cursor: string | undefined;
	do {
		const page = await env.ALERTS_KV.list<Subscription>({ prefix, cursor });
		for (const key of page.keys) {
			if (key.metadata?.confirmed) out.push({ ...key.metadata, s: key.name.slice(prefix.length) });
		}
		cursor = page.list_complete ? undefined : page.cursor;
	} while (cursor);
	return out;
}

export async function readAlertState(): Promise<AlertState | null> {
	return env.ALERTS_KV.get<AlertState>(STATE_KEY, 'json');
}

export const writeAlertState = (state: AlertState) =>
	env.ALERTS_KV.put(STATE_KEY, JSON.stringify(state));

export async function sendMessage(to: string, message: Message): Promise<void> {
	await env.EMAIL.send({ from: FROM, replyTo: REPLY_TO, to, ...message });
}

export const allowSignup = async (key: string) =>
	(await env.ALERT_SIGNUP_LIMIT.limit({ key })).success;

/**
 * One confirmation email per address per hour across every bathing water, so
 * the form cannot walk a stranger's inbox through the whole catalogue. Returns
 * false, and claims nothing, when one went inside the hour.
 */
export async function claimConfirmationSlot(s: string): Promise<boolean> {
	const key = `recent:${s}`;
	if ((await env.ALERTS_KV.get(key)) !== null) return false;
	await env.ALERTS_KV.put(key, '1', { expirationTtl: 60 * 60 });
	return true;
}
