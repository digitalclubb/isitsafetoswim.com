import { getLocationById } from '#lib/data/locations.ts';
import type { MapColours } from '#lib/map/types.ts';
import { alertMessage } from './messages.ts';
import { confirmedSubscribers, readAlertState, sendMessage, writeAlertState } from './store.ts';
import { nextAlertState } from './transitions.ts';

/**
 * ponytail: a per-run cap rather than a queue. It bounds a storm that turns
 * dozens of beaches to No at once against the monthly email quota and the
 * run's subrequest budget. Past it the rest are dropped, not retried; move
 * sending onto a Queue if subscriber numbers ever make that likely.
 */
const MAX_SENDS_PER_RUN = 300;

/**
 * Called by the hourly map run with the snapshot it has just written, so an
 * alert can never disagree with the map or the page about the verdict.
 *
 * The state is written before anything is sent. A run that dies halfway then
 * misses some emails rather than sending them twice on the next run, and a
 * repeated alert about sewage is the worse failure for a list people chose to
 * join.
 */
export async function notifyChanges(
	blob: MapColours,
	feedFailed: string[]
): Promise<{ events: number; sent: number; failed: number }> {
	const previous = (await readAlertState()) ?? {};
	const { state, events } = nextAlertState(previous, blob.colours, new Set(feedFailed));
	await writeAlertState(state);

	let sent = 0;
	let failed = 0;
	for (const event of events) {
		const location = getLocationById(event.id);
		if (!location) continue;
		for (const sub of await confirmedSubscribers(event.id)) {
			if (sent + failed >= MAX_SENDS_PER_RUN) return { events: events.length, sent, failed };
			const message = alertMessage(
				location.name,
				location.slug,
				event.kind,
				event.verdict,
				blob.generatedAt,
				{ b: event.id, s: sub.s, t: sub.token }
			);
			try {
				await sendMessage(sub.email, message);
				sent += 1;
			} catch {
				failed += 1;
			}
		}
	}
	return { events: events.length, sent, failed };
}
