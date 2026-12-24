import { waitUntil } from 'cloudflare:workers';
import { fail } from '@sveltejs/kit';
import { confirmationMessage } from '#lib/alerts/messages.ts';
import { clientKey, emailHash, normaliseEmail } from '#lib/alerts/ref.ts';
import {
	allowSignup,
	claimConfirmationSlot,
	deleteSubscription,
	readSubscription,
	sendMessage,
	writeSubscription
} from '#lib/alerts/store.ts';
import { getLocationById } from '#lib/data/locations.ts';
import type { Location } from '#lib/data/types.ts';
import type { Actions, PageServerLoad } from './$types';

export const prerender = false;

export const load: PageServerLoad = ({ setHeaders }) => {
	setHeaders({ 'cache-control': 'no-store' });
};

/**
 * Everything that depends on whether the address is already known happens
 * here, after the response has gone. Answering only once it finished would
 * make a new address measurably slower than a known one, and the form would
 * tell anyone who is subscribed.
 */
async function signUp(location: Location, email: string): Promise<void> {
	const s = await emailHash(email);
	const existing = await readSubscription(location.id, s);
	if (existing?.confirmed) return;
	if (!(await claimConfirmationSlot(s))) return;

	// A resend keeps the first token, so the earlier email still works.
	const token = existing?.token ?? crypto.randomUUID();
	await writeSubscription(location.id, s, { email, token, confirmed: false, sentAt: Date.now() });
	try {
		await sendMessage(email, confirmationMessage(location.name, { b: location.id, s, t: token }));
	} catch {
		// Nothing was sent, so a brand new sign-up should not linger. An earlier
		// pending one is left alone: its first email still works.
		if (!existing) await deleteSubscription(location.id, s).catch(() => {});
	}
}

export const actions: Actions = {
	default: async ({ request, getClientAddress }) => {
		const form = await request.formData();
		const location = getLocationById(String(form.get('b') ?? ''));
		if (!location) return fail(400, { error: 'location' as const });
		const beach = { name: location.name, slug: location.slug };

		// A field people cannot see. Anything that fills it in is a bot, and it is
		// told it succeeded so it learns nothing.
		if (form.get('website')) return { sent: true, ...beach };

		const email = normaliseEmail(form.get('email'));
		if (!email) return fail(400, { error: 'email' as const, ...beach });
		if (!(await allowSignup(clientKey(getClientAddress())))) {
			return fail(429, { error: 'busy' as const, ...beach });
		}

		waitUntil(signUp(location, email).catch(() => {}));
		return { sent: true, ...beach };
	}
};
