import { parseRef } from '#lib/alerts/ref.ts';
import { readByRef, writeSubscription } from '#lib/alerts/store.ts';
import { getLocationById } from '#lib/data/locations.ts';
import type { Actions, PageServerLoad } from './$types';

export const prerender = false;

/**
 * The link only shows a button. Mail scanners open every link in an email, and
 * confirming on that GET would sign up anyone whose address was typed in by a
 * stranger the moment their scanner looked.
 */
export const load: PageServerLoad = async ({ url, setHeaders }) => {
	setHeaders({ 'cache-control': 'no-store' });
	const ref = parseRef(url.searchParams);
	const sub = ref && (await readByRef(ref));
	if (!ref || !sub) return { valid: false as const };
	return {
		valid: true as const,
		ref,
		name: getLocationById(ref.b)?.name ?? '',
		confirmed: sub.confirmed
	};
};

export const actions: Actions = {
	default: async ({ request }) => {
		const ref = parseRef(await request.formData());
		const sub = ref && (await readByRef(ref));
		if (!ref || !sub) return { done: false };
		if (!sub.confirmed) await writeSubscription(ref.b, ref.s, { ...sub, confirmed: true });
		const location = getLocationById(ref.b);
		return { done: true, name: location?.name ?? '', slug: location?.slug ?? '' };
	}
};
