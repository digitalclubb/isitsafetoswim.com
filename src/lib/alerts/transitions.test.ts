import { describe, expect, it } from 'vitest';
import { nextAlertState } from './transitions';

describe('nextAlertState', () => {
	it('records a beach seen for the first time without an email', () => {
		const { state, events } = nextAlertState({}, { a: 'no', b: 'yes' });
		expect(state).toEqual({ a: 'no', b: 'clear' });
		expect(events).toEqual([]);
	});

	it('emails the moment a beach turns to No', () => {
		const { state, events } = nextAlertState({ a: 'clear' }, { a: 'no' });
		expect(state.a).toBe('no');
		expect(events).toEqual([{ id: 'a', kind: 'no', verdict: 'no' }]);
	});

	it('does not repeat the No email while it stays No', () => {
		expect(nextAlertState({ a: 'no' }, { a: 'no' }).events).toEqual([]);
	});

	it('waits a second run before saying a No has cleared', () => {
		const first = nextAlertState({ a: 'no' }, { a: 'caution' });
		expect(first.state.a).toBe('clearing');
		expect(first.events).toEqual([]);

		const second = nextAlertState(first.state, { a: 'caution' });
		expect(second.state.a).toBe('clear');
		expect(second.events).toEqual([{ id: 'a', kind: 'cleared', verdict: 'caution' }]);
	});

	it('sends nothing when a No flickers off for one run and back', () => {
		const off = nextAlertState({ a: 'no' }, { a: 'yes' });
		const back = nextAlertState(off.state, { a: 'no' });
		expect([...off.events, ...back.events]).toEqual([]);
		expect(back.state.a).toBe('no');
	});

	it('ignores moves between Yes and Caution', () => {
		expect(nextAlertState({ a: 'clear' }, { a: 'caution' }).events).toEqual([]);
	});

	it('keeps the mark of a beach missing from this run', () => {
		const { state, events } = nextAlertState({ a: 'clearing', b: 'no' }, { b: 'no' });
		expect(state).toEqual({ a: 'clearing', b: 'no' });
		expect(events).toEqual([]);
	});

	it('holds a No through a feed outage of any length', () => {
		const held = new Set(['a']);
		let state = nextAlertState({ a: 'no' }, { a: 'yes' }, held).state;
		state = nextAlertState(state, { a: 'yes' }, held).state;
		const third = nextAlertState(state, { a: 'yes' }, held);
		expect(third.state.a).toBe('no');
		expect(third.events).toEqual([]);
	});

	it('still sends a No that arrives while a feed is flagged', () => {
		const { events } = nextAlertState({ a: 'clear' }, { a: 'no' }, new Set(['a']));
		expect(events).toEqual([{ id: 'a', kind: 'no', verdict: 'no' }]);
	});

	it('records a first-seen beach even when its feed failed', () => {
		expect(nextAlertState({}, { a: 'yes' }, new Set(['a'])).state.a).toBe('clear');
	});

	it('lists warnings ahead of all-clears', () => {
		const { events } = nextAlertState({ a: 'clearing', b: 'clear' }, { a: 'yes', b: 'no' });
		expect(events.map((e) => e.kind)).toEqual(['no', 'cleared']);
	});
});
