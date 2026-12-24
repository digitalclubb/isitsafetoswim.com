import type { DischargeEvent, Location } from '#lib/data/types.ts';
import { parseLondonNaive } from '#lib/util/time.ts';
import { haversineMetres } from './geo';
import { fetchJson } from './http';
import { fetchThamesDischarges } from './thames';

/**
 * Map an EA-reported sewerage undertaker to a public ArcGIS FeatureServer.
 * Each endpoint exposes near-real-time event monitoring for storm overflows
 * with at least: a status flag (1 discharging / 0 not), the latest start and
 * end timestamps, the receiving water, and a point geometry in WGS84.
 *
 * The layer names vary between companies; we keep one canonical URL per
 * company and standardise the fields downstream. Companies not yet mapped
 * fall through to an empty result, which the engine treats the same way as
 * "no signal available".
 */
const OVERFLOW_ENDPOINTS: Record<string, string> = {
	'Anglian Water Services Limited':
		'https://services3.arcgis.com/VCOY1atHWVcDlvlJ/arcgis/rest/services/stream_service_outfall_locations_view/FeatureServer/0/query',
	'Southern Water Services Limited':
		'https://services-eu1.arcgis.com/6qJmARkS2dt2IjVA/arcgis/rest/services/SouthernWater_StormOverflowActivity_PROD_view/FeatureServer/0/query',
	'Northumbrian Water Limited':
		'https://services-eu1.arcgis.com/MSNNjkZ51iVh8yBj/arcgis/rest/services/Northumbrian_Water_Storm_Overflows_PROD/FeatureServer/0/query',
	'South West Water Limited':
		'https://services-eu1.arcgis.com/OMdMOtfhATJPcHe3/arcgis/rest/services/NEH_outlets_PROD/FeatureServer/0/query',
	'Yorkshire Water Services Ltd':
		'https://services-eu1.arcgis.com/1WqkK5cDKUbF0CkH/arcgis/rest/services/YW_Storm_Overflow_Activity/FeatureServer/0/query',
	'United Utilities Water Limited':
		'https://services5.arcgis.com/5eoLvR0f8HKb7HWP/arcgis/rest/services/United_Utilities_Storm_Overflow_Activity/FeatureServer/0/query',
	'Severn Trent Water Limited':
		'https://services1.arcgis.com/NO7lTIlnxRMMG9Gw/arcgis/rest/services/Severn_Trent_Storm_Overflow_Activity/FeatureServer/0/query',
	'Wessex Water Services Limited':
		'https://services.arcgis.com/3SZ6e0uCvPROr4mS/arcgis/rest/services/Wessex_Water_Storm_Overflow_Activity/FeatureServer/0/query',
	// Welsh Water's live feed is the one behind its own public storm-overflow
	// map. The service is named Spill_Prod__view, and it reports status as a
	// phrase rather than the 0/1 flag the English companies use.
	'Dwr Cymru Cyfyngedig':
		'https://services3.arcgis.com/KLNF7YxtENPLYVey/arcgis/rest/services/Spill_Prod__view/FeatureServer/0/query'
};

/**
 * Each operator's own public storm-overflow map, so a reader can check a spill
 * we report against the company that reported it. Keyed by the same operator
 * names as OVERFLOW_ENDPOINTS, plus Thames Water, which is on its own API.
 * The label is what the link says: the EA's legal names ("Dwr Cymru
 * Cyfyngedig") are not what the company calls itself.
 */
const OPERATOR_MAPS: Record<string, { label: string; url: string }> = {
	'Anglian Water Services Limited': {
		label: 'Anglian Water',
		url: 'https://www.anglianwater.co.uk/environment/storm-overflows/storm-overflow-map/'
	},
	'Southern Water Services Limited': {
		label: 'Southern Water',
		url: 'https://www.southernwater.co.uk/our-region/clean-rivers-and-seas-task-force/rivers-and-seas-watchi/'
	},
	'Northumbrian Water Limited': {
		label: 'Northumbrian Water',
		url: 'https://experience.arcgis.com/experience/38baf2cf48d74b8196539ef315bea6b5'
	},
	'South West Water Limited': {
		label: 'South West Water',
		url: 'https://www.southwestwater.co.uk/environment/rivers-and-bathing-waters/waterfitlive/storm-overflow-map'
	},
	'Yorkshire Water Services Ltd': {
		label: 'Yorkshire Water',
		url: 'https://www.yorkshirewater.com/environment/river-health/storm-overflow-investment/live-map/'
	},
	'United Utilities Water Limited': {
		label: 'United Utilities',
		url: 'https://www.unitedutilities.com/better-rivers/storm-overflow-map/'
	},
	'Severn Trent Water Limited': {
		label: 'Severn Trent',
		url: 'https://www.stwater.co.uk/in-my-area/storm-overflow-map/'
	},
	'Wessex Water Services Limited': {
		label: 'Wessex Water',
		url: 'https://www.wessexwater.co.uk/your-wastewater/coast-and-rivers-watch'
	},
	'Dwr Cymru Cyfyngedig': {
		label: 'Welsh Water',
		url: 'https://corporate.dwrcymru.com/en/community/environment/storm-overflow-map'
	},
	'Thames Water Utilities Limited': {
		label: 'Thames Water',
		url: 'https://www.thameswater.co.uk/edm-map'
	}
};

function normaliseOperatorKey(input: string): string {
	return input
		.toLowerCase()
		.replace(/\bwater\b/g, '')
		.replace(/\bservices\b/g, '')
		.replace(/\blimited\b|\bltd\b/g, '')
		.replace(/cyfyngedig/g, '')
		.replace(/[^a-z]+/g, '');
}

const NORMALISED_MAPS = new Map<string, { label: string; url: string }>();
for (const [name, entry] of Object.entries(OPERATOR_MAPS)) {
	NORMALISED_MAPS.set(normaliseOperatorKey(name), entry);
}

/**
 * The operator's own map for a site, so the page can offer a second source for
 * a spill it reports. Null where we have no map, which is every site outside
 * England and Wales.
 */
export function operatorMap(name: string | undefined): { label: string; url: string } | null {
	if (!name) return null;
	return NORMALISED_MAPS.get(normaliseOperatorKey(name)) ?? null;
}

const NORMALISED_ENDPOINTS = new Map<string, string>();
for (const [name, url] of Object.entries(OVERFLOW_ENDPOINTS)) {
	NORMALISED_ENDPOINTS.set(normaliseOperatorKey(name), url);
}

function lookupEndpoint(name: string | undefined): string | undefined {
	if (!name) return undefined;
	const direct = OVERFLOW_ENDPOINTS[name];
	if (direct) return direct;
	const key = normaliseOperatorKey(name);
	const fuzzy = NORMALISED_ENDPOINTS.get(key);
	if (fuzzy) return fuzzy;
	return undefined; // Thames Water is on its own API, handled in fetchRecentDischarges.
}

export function isThamesWater(name: string | undefined): boolean {
	return Boolean(name) && normaliseOperatorKey(name as string).includes('thames');
}

/**
 * Whether any storm-overflow feed exists for this site. `fetchRecentDischarges`
 * returns an empty array both when it looked and found nothing and when there
 * was nothing to look at, so an empty list is an all-clear only when this is
 * true. It is false for all 237 sites outside England, whose catalogue rows
 * carry no sewerage undertaker, and reporting "no sewage" for those would be
 * asserting the result of a check that never ran.
 */
export function hasDischargeFeed(location: Location): boolean {
	return (
		Boolean(lookupEndpoint(location.sewerageUndertaker)) || isThamesWater(location.sewerageUndertaker)
	);
}

interface FeatureCollection {
	features?: Array<{
		geometry?: { coordinates?: number[] };
		properties?: Record<string, unknown>;
	}>;
}

function metresPerDegreeLat(): number {
	return 111_320;
}

function metresPerDegreeLon(lat: number): number {
	return 111_320 * Math.cos((lat * Math.PI) / 180);
}

function bbox(centre: { lat: number; lon: number }, radiusMetres: number) {
	const dLat = radiusMetres / metresPerDegreeLat();
	const dLon = radiusMetres / metresPerDegreeLon(centre.lat);
	return {
		minLat: centre.lat - dLat,
		maxLat: centre.lat + dLat,
		minLon: centre.lon - dLon,
		maxLon: centre.lon + dLon
	};
}

function parseDate(value: unknown): string | undefined {
	if (typeof value === 'number' && Number.isFinite(value)) {
		return new Date(value).toISOString();
	}
	if (typeof value === 'string') {
		// These feeds are all UK operators and several publish a naive local
		// timestamp, which Date.parse would read in the host's zone (UTC on
		// Workers) and place an hour into the future all summer.
		const t = parseLondonNaive(value);
		return t === null ? undefined : new Date(t).toISOString();
	}
	return undefined;
}

function readString(props: Record<string, unknown>, keys: string[]): string | undefined {
	for (const k of keys) {
		const v = props[k];
		if (typeof v === 'string' && v.trim()) return v.trim();
	}
	return undefined;
}

/**
 * Whether a feed's status field means "discharging right now". The English
 * company feeds use a 1/0 flag; Welsh Water publishes a phrase.
 *
 * The negative forms are tested first and are the reason this is not a plain
 * substring match: "Overflow Not Operating (Has in the last 24 hours)" contains
 * "Operating", so a naive test would report a finished spill as still running
 * and push the beach to a hard No.
 */
export function isDischarging(status: unknown): boolean {
	if (status === 1 || status === '1') return true;
	if (typeof status !== 'string') return false;
	const lower = status.toLowerCase();
	if (/\bnot\b|\bno\b|ceased|stopped|offline|investigation/.test(lower)) return false;
	return /discharg|operating|active|spill/.test(lower);
}

function buildEvent(
	props: Record<string, unknown>,
	geometry: { coordinates?: number[] } | undefined,
	centre: { lat: number; lon: number }
): DischargeEvent | null {
	const lon = Number(geometry?.coordinates?.[0]);
	const lat = Number(geometry?.coordinates?.[1]);
	if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
	const status = props.Status ?? props.status ?? props.AlertStatus;
	const ongoing = isDischarging(status);
	const startedAt =
		parseDate(props.StatusStart) ??
		parseDate(props.LatestEventStart) ??
		parseDate(props.start_time) ??
		parseDate(props.start_date_time_discharge) ??
		parseDate(props.StatusChange);
	const endedAt =
		parseDate(props.LatestEventEnd) ??
		parseDate(props.end_time) ??
		parseDate(props.stop_date_time_discharge) ??
		parseDate(props.StatusEnd);

	// Without a real start timestamp we cannot reason about recency, so drop
	// the event rather than synthesise a "now" fallback. Same for non-ongoing
	// events with no end time — they cannot enter the horizon filter sensibly.
	if (!startedAt) return null;
	if (!ongoing && !endedAt) return null;

	const outfallName =
		readString(props, [
			'Id',
			'OutfallName',
			'Outfall_Name',
			'SiteName',
			'Asset_ID',
			'asset_name',
			'name'
		]) ?? 'Outfall';
	const receivingWater = readString(props, [
		'ReceivingWaterCourse',
		'Receiving Water',
		'ReceivingWater',
		'Receiving_Water'
	]);
	return {
		outfallName,
		receivingWater,
		distanceMetres: Math.round(haversineMetres(centre, { lat, lon })),
		startedAt,
		endedAt: ongoing ? undefined : endedAt,
		ongoing,
		lat,
		lon
	};
}

export async function fetchRecentDischarges(
	location: Location,
	signal?: AbortSignal
): Promise<DischargeEvent[]> {
	const endpoint = lookupEndpoint(location.sewerageUndertaker);
	if (!endpoint) {
		if (isThamesWater(location.sewerageUndertaker)) {
			return fetchThamesDischarges(location, signal);
		}
		return [];
	}
	const centre = { lat: location.lat, lon: location.lon };
	const box = bbox(centre, 10_000);
	const where = encodeURIComponent('1=1');
	const url = `${endpoint}?where=${where}&outFields=*&f=geojson&outSR=4326&geometry=${box.minLon},${box.minLat},${box.maxLon},${box.maxLat}&geometryType=esriGeometryEnvelope&spatialRel=esriSpatialRelIntersects`;
	// A failed fetch rejects rather than returning no events. Every page caller
	// settles it to [] already; the colour run needs to tell "no discharges"
	// from "could not ask", or a feed outage reads as an all-clear email.
	const body = await fetchJson<FeatureCollection>(url, { signal });
	const events: DischargeEvent[] = [];
	const horizon = Date.now() - 48 * 60 * 60 * 1000;
	for (const feature of body.features ?? []) {
		const event = buildEvent(feature.properties ?? {}, feature.geometry, centre);
		if (!event) continue;
		if (event.distanceMetres > 10_000) continue;
		const referenceTime = Date.parse(event.endedAt ?? event.startedAt);
		if (!event.ongoing && Number.isFinite(referenceTime) && referenceTime < horizon) continue;
		events.push(event);
	}
	events.sort((a, b) => a.distanceMetres - b.distanceMetres);
	return events;
}
