import { parseSaved } from './parse.ts';

/**
 * Bathing waters the reader has saved, kept in this browser only. Nothing is
 * sent to the server, so there is no account and nothing to sign in to. Empty
 * on the server and until loadSaved runs, so prerendered and cached HTML never
 * carries one reader's list.
 */
const KEY = 'saved-beaches';

export const saved = $state<{ ids: string[]; ready: boolean }>({ ids: [], ready: false });

/** Call from onMount. */
export function loadSaved(): void {
	try {
		saved.ids = parseSaved(localStorage.getItem(KEY));
	} catch {
		// Storage blocked by the browser: saving is simply unavailable.
		return;
	}
	saved.ready = true;
}

/** Newest first, so the beach just saved leads the homepage list. */
export function toggleSaved(id: string): void {
	const next = saved.ids.includes(id) ? saved.ids.filter((x) => x !== id) : [id, ...saved.ids];
	try {
		localStorage.setItem(KEY, JSON.stringify(next));
	} catch {
		// Leave the list as it was rather than show a save that will not survive
		// a reload, and hide the button rather than leave one that does nothing.
		saved.ready = false;
		return;
	}
	saved.ids = next;
}
