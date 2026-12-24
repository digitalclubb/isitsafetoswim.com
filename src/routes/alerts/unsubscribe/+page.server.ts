import { parseRef } from '#lib/alerts/ref.ts';
import { deleteSubscription, readByRef } from '#lib/alerts/store.ts';
import { getLocationById } from '#lib/data/locations.ts';
import type { Actions, PageServerLoad } from './$types';

export const prerender = false;

/** A button rather than unsubscribing on load, for the same mail-scanner reason as confirm. */
export const load: PageServerLoad = async ({ url, setHeaders }) => {
	setHeaders({ 'cache-control': 'no-store' });
	const ref = parseRef(url.searchParams);
	const sub = ref && (await readByRef(ref));
	if (!ref || !sub) return { valid: false as const };
	return { valid: true as const, ref, name: getLocationById(ref.b)?.name ?? '' };
};

export const actions: Actions = {
	default: async ({ request }) => {
		const ref = parseRef(await request.formData());
		// The token must still match: an unsubscribe link cannot be forged for
		// someone else's address.
		if (ref && (await readByRef(ref))) await deleteSubscription(ref.b, ref.s);
		return { done: true, name: (ref && getLocationById(ref.b)?.name) || '' };
	}
};
