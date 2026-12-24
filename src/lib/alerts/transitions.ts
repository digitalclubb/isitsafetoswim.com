import type { Verdict } from '#lib/data/types.ts';

/**
 * What each bathing water last told its subscribers. `clearing` is one hourly
 * run out of No: the cleared email waits for a second, because a single run
 * can lose a No to a storm-overflow feed that failed to answer (the colour run
 * reads a failed fetch as no discharges), and a false all-clear is the one
 * email this must never send.
 */
export type AlertMark = 'no' | 'clearing' | 'clear';
export type AlertState = Record<string, AlertMark>;

export interface AlertEvent {
	id: string;
	kind: 'no' | 'cleared';
	/** Today's verdict, which for a cleared event is Caution or Yes. */
	verdict: Verdict;
}

/**
 * Pure: fold one run's colours into the state and say who to tell. A beach seen
 * for the first time is recorded without an email, so the first run after
 * deploy, or a newly designated site, never fires an alert for a state that
 * did not change. A beach missing from this run keeps its mark, and so does
 * one whose storm-overflow feed failed and reads anything but No: without the
 * feed, its verdict cannot show that a No has cleared, however long the
 * outage lasts.
 */
export function nextAlertState(
	previous: AlertState,
	colours: Record<string, Verdict>,
	feedFailed: ReadonlySet<string> = new Set()
): { state: AlertState; events: AlertEvent[] } {
	const state: AlertState = { ...previous };
	const events: AlertEvent[] = [];

	for (const [id, verdict] of Object.entries(colours)) {
		const mark = previous[id];
		if (verdict !== 'no' && feedFailed.has(id) && mark !== undefined) continue;
		if (verdict === 'no') {
			if (mark === 'clear') events.push({ id, kind: 'no', verdict });
			state[id] = 'no';
			continue;
		}
		if (mark === undefined || mark === 'clear') {
			state[id] = 'clear';
			continue;
		}
		if (mark === 'clearing') {
			events.push({ id, kind: 'cleared', verdict });
			state[id] = 'clear';
		} else {
			state[id] = 'clearing';
		}
	}

	// Warnings first, so a run that hits the send cap drops all-clears, not Nos.
	events.sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'no' ? -1 : 1));
	return { state, events };
}
