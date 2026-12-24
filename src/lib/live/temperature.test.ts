import { describe, expect, it } from 'vitest';
import { parseSeaTemperature, seaTemperatureBand, weekChange } from './temperature';

describe('seaTemperatureBand', () => {
	it('flags very cold and cold water with a shock-risk note', () => {
		expect(seaTemperatureBand(9).tone).toBe('no');
		expect(seaTemperatureBand(9).note).toMatch(/cold-water shock/i);
		expect(seaTemperatureBand(13).tone).toBe('caution');
		expect(seaTemperatureBand(13).note).toMatch(/cold-water shock/i);
	});

	it('treats 15°C and above as no longer a shock risk', () => {
		expect(seaTemperatureBand(16).note).toBeUndefined();
		expect(seaTemperatureBand(16).label).toBe('Cool');
		expect(seaTemperatureBand(16).tone).toBe('neutral');
		expect(seaTemperatureBand(19).tone).toBe('yes');
		expect(seaTemperatureBand(22).label).toBe('Warm');
	});

	it('places boundaries at 12, 15, 18 and 21', () => {
		expect(seaTemperatureBand(11.9).label).toBe('Very cold');
		expect(seaTemperatureBand(12).label).toBe('Cold');
		expect(seaTemperatureBand(15).label).toBe('Cool');
		expect(seaTemperatureBand(18).label).toBe('Mild');
		expect(seaTemperatureBand(21).label).toBe('Warm');
	});
});

describe('parseSeaTemperature', () => {
	const dates = [
		'2026-12-18',
		'2026-12-19',
		'2026-12-20',
		'2026-12-21',
		'2026-12-22',
		'2026-12-23',
		'2026-12-24'
	];

	it('reads the current value and a full week ending today', () => {
		const parsed = parseSeaTemperature({
			current: { sea_surface_temperature: 10.74 },
			daily: { time: dates, sea_surface_temperature_mean: [11.21, 11.1, 11, 10.9, 10.7, 10.8, 10.66] }
		});
		expect(parsed.current).toBe(10.7);
		expect(parsed.week).toHaveLength(7);
		expect(parsed.week[0]).toEqual({ date: '2026-12-18', celsius: 11.2 });
		expect(parsed.week[6]).toEqual({ date: '2026-12-24', celsius: 10.7 });
	});

	it('gives no series when any day is missing, rather than mislabel the gap', () => {
		const parsed = parseSeaTemperature({
			current: { sea_surface_temperature: 10.7 },
			daily: { time: dates, sea_surface_temperature_mean: [11, 11, null, 10.9, 10.7, 10.8, 10.7] }
		});
		expect(parsed.current).toBe(10.7);
		expect(parsed.week).toEqual([]);
	});

	it('gives no series when the response is short or absent', () => {
		expect(
			parseSeaTemperature({
				daily: { time: dates.slice(5), sea_surface_temperature_mean: [10.8, 10.7] }
			}).week
		).toEqual([]);
		expect(parseSeaTemperature({}).week).toEqual([]);
		expect(parseSeaTemperature({}).current).toBeNull();
	});
});

describe('weekChange', () => {
	const day = (celsius: number) => ({ date: '2026-12-24', celsius });

	it('states the direction and size of a real change', () => {
		expect(weekChange([day(11.3), day(10.9), day(10.7)])).toBe('Down 0.6°C on a week ago.');
		expect(weekChange([day(14), day(15.2)])).toBe('Up 1.2°C on a week ago.');
	});

	it('treats a change inside the model wobble as none', () => {
		expect(weekChange([day(10.7), day(10.9)])).toBe('About the same as a week ago.');
	});

	it('says nothing without a series', () => {
		expect(weekChange([day(10)])).toBe('');
	});
});
