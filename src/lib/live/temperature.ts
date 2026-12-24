import type { Location, SeaTemperatureDay } from '#lib/data/types.ts';
import { fetchJson } from './http';

/**
 * Sea-surface temperature from the Open-Meteo Marine API (open, no key). Used as
 * a cold-water-shock safety cue, not as a pollution-verdict input. Rivers and
 * lakes are not on the marine grid (it returns null for them), so inland sites
 * skip the call entirely. Fails closed to null so it never blocks the verdict.
 *
 * The same request carries the last week of daily means, so the trend costs no
 * extra call. Dates are London days, so "a week ago" matches the reader's.
 */
const MARINE_ENDPOINT = 'https://marine-api.open-meteo.com/v1/marine';

/** Six past days plus today: a week, ending today. */
const PAST_DAYS = 6;

export interface SeaTemperature {
	current: number | null;
	week: SeaTemperatureDay[];
}

interface MarineBody {
	current?: { sea_surface_temperature?: number | null };
	daily?: { time?: string[]; sea_surface_temperature_mean?: Array<number | null> };
}

function tenth(t: unknown): number | null {
	return typeof t === 'number' && Number.isFinite(t) ? Math.round(t * 10) / 10 : null;
}

/**
 * Pure so the gap handling is testable. The page says "a week ago" and labels
 * the last point "Today", and spaces points one day apart, so a series with
 * any day missing is no series at all rather than one mislabelled.
 */
export function parseSeaTemperature(body: MarineBody): SeaTemperature {
	const times = body.daily?.time ?? [];
	const means = body.daily?.sea_surface_temperature_mean ?? [];
	const week = times.flatMap((date, i) => {
		const celsius = tenth(means[i]);
		return celsius === null ? [] : [{ date, celsius }];
	});
	const complete = times.length === PAST_DAYS + 1 && week.length === times.length;
	return {
		current: tenth(body.current?.sea_surface_temperature),
		week: complete ? week : []
	};
}

export async function fetchSeaTemperature(
	location: Location,
	signal?: AbortSignal
): Promise<SeaTemperature | null> {
	if (location.waterType === 'inland') return null;
	const url =
		`${MARINE_ENDPOINT}?latitude=${location.lat.toFixed(3)}&longitude=${location.lon.toFixed(3)}` +
		`&current=sea_surface_temperature&daily=sea_surface_temperature_mean` +
		`&past_days=${PAST_DAYS}&forecast_days=1&timezone=Europe%2FLondon`;
	try {
		return parseSeaTemperature(await fetchJson<MarineBody>(url, { signal }));
	} catch {
		return null;
	}
}

/**
 * Change across the week, for the sentence under the reading. Under 0.3°C is
 * inside the model's day-to-day wobble, so it reads as no change rather than
 * a trend.
 */
export function weekChange(week: SeaTemperatureDay[]): string {
	if (week.length < 2) return '';
	const delta = Math.round((week[week.length - 1].celsius - week[0].celsius) * 10) / 10;
	if (Math.abs(delta) < 0.3) return 'About the same as a week ago.';
	return `${delta < 0 ? 'Down' : 'Up'} ${Math.abs(delta).toFixed(1)}°C on a week ago.`;
}

export interface TemperatureBand {
	label: string;
	tone: 'yes' | 'caution' | 'no' | 'neutral';
	note?: string;
}

/**
 * Band a sea temperature for cold-water-shock guidance. Cold-water shock risk is
 * pronounced below about 15°C, so those bands carry a safety note.
 */
export function seaTemperatureBand(celsius: number): TemperatureBand {
	if (celsius < 12) {
		return {
			label: 'Very cold',
			tone: 'no',
			note: 'High cold-water shock risk. Acclimatise slowly or stay out.'
		};
	}
	if (celsius < 15) {
		return {
			label: 'Cold',
			tone: 'caution',
			note: 'Cold-water shock risk. Enter slowly and do not swim alone.'
		};
	}
	if (celsius < 18) return { label: 'Cool', tone: 'neutral' };
	if (celsius < 21) return { label: 'Mild', tone: 'yes' };
	return { label: 'Warm', tone: 'yes' };
}
