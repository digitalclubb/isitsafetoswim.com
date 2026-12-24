import type {
	Classification,
	Country,
	CurrentAssessment,
	DischargeEvent,
	RecentSample,
	RiskForecast,
	Verdict,
	VerdictFactor,
	VerdictResult
} from '#lib/data/types.ts';
import { londonFullDate } from '#lib/util/time.ts';

/**
 * The verdict engine combines four signals into one British-English answer:
 *   1. EA annual compliance classification.
 *   2. Daily pollution-risk forecast (in season only).
 *   3. Recent storm-overflow discharges within range.
 *   4. Rainfall in the last 24 hours.
 *
 * It is intentionally a pure function. All I/O happens upstream so the
 * engine is fully unit-tested and never throws on missing data.
 */
export interface VerdictInputs {
	classification: Classification;
	latestSample: RecentSample | null;
	riskForecast: RiskForecast | null;
	recentDischarges: DischargeEvent[];
	rainfall24hMm: number | null;
	/**
	 * Coastal and inland waters have different sample standards. Defaults to the
	 * stricter coastal cut-offs when unknown.
	 */
	waterType?: 'coastal' | 'inland';
	/**
	 * EA flag: is this site's water quality degraded by heavy rain? When the EA
	 * says no (false), rainfall is still reported but does not on its own raise a
	 * caution. Unknown (null/undefined) is treated as "might be", so rainfall can
	 * still caution.
	 */
	rainImpacted?: boolean | null;
	/**
	 * Whether a storm-overflow feed exists for this site at all. When false the
	 * empty discharge list means "not checked" rather than "nothing found", so
	 * the verdict must not claim an all-clear on sewage. Defaults to true.
	 */
	hasDischargeFeed?: boolean;
	/** Sets the bathing-season dates. Defaults to the England and Wales season. */
	country?: Country;
	/**
	 * The regulator's own current judgement, where it publishes one instead of an
	 * annual classification. Only Northern Ireland has this today.
	 */
	currentAssessment?: CurrentAssessment | null;
	now: Date;
}

const DISTANCE_NEARBY_M = 2_000;
const DISTANCE_RELEVANT_M = 5_000;
const DISTANCE_WIDER_M = 10_000;
const RECOVERY_WINDOW_HOURS = 12;
const RECENT_WINDOW_HOURS = 48;
const HEAVY_RAIN_MM = 15;
const NOTICEABLE_RAIN_MM = 8;

/**
 * How long a feed may report one discharge as running before we stop treating
 * it as a hard No. The feeds send no heartbeat, so a dead monitor stuck on
 * "Start" looks exactly like a long spill: Southern Water's SWS00007 off
 * Brighton read "ongoing since 28 September" for eight weeks with no update.
 * Past this it still shows and still cautions, it just no longer pins a beach
 * at No for months on what is most likely a stuck status.
 */
export const ONGOING_UNCONFIRMED_DAYS = 7;

/**
 * Past this the stuck report stops moving the verdict at all, the same window
 * after which a sample stops deciding it. It still shows as a dated factor and
 * in the discharge list. Brighton Central, rated Excellent, read Caution from
 * October to December on SWS00007's unmoved "Start", and a verdict that cries
 * wolf for a season teaches readers to ignore the real ones.
 */
export const ONGOING_IGNORED_DAYS = 28;

function ongoingAgeHours(d: { ongoing: boolean; startedAt: string }, now: Date): number | null {
	return d.ongoing ? hoursSince(d.startedAt, now) : null;
}

/** A discharge the feed calls ongoing that started too long ago to take on trust. */
export function isUnconfirmedOngoing(
	d: { ongoing: boolean; startedAt: string },
	now: Date = new Date()
): boolean {
	const age = ongoingAgeHours(d, now);
	return age !== null && age > ONGOING_UNCONFIRMED_DAYS * 24;
}

/** A stuck report so old it no longer counts towards the verdict. */
function isIgnoredOngoing(d: { ongoing: boolean; startedAt: string }, now: Date): boolean {
	const age = ongoingAgeHours(d, now);
	return age !== null && age > ONGOING_IGNORED_DAYS * 24;
}

/**
 * How long a sample keeps deciding the verdict. The regulator samples weekly in
 * season, so anything older than this is a gap or the tail of last season. Such
 * a reading is still shown as a factor, dated, but it no longer drives a No: a
 * high result from late September should not hold a beach at No until May.
 */
export const SAMPLE_CURRENT_DAYS = 28;

/**
 * Single-sample risk cut-offs in cfu/100ml. There is no statutory single-sample
 * standard (classification is a multi-year percentile), so these adopt the
 * revised Bathing Water Directive percentile boundaries as proxy cut-offs:
 * "elevated" at the Good 95th-percentile boundary, "high" at roughly twice it.
 * Coastal and inland differ, and intestinal enterococci runs lower than E. coli
 * and is often the limiting parameter at the coast, so the two are assessed
 * separately and the worse result wins.
 */
const SAMPLE_THRESHOLDS = {
	coastal: {
		'E. coli': { elevated: 500, high: 1_000 },
		'intestinal enterococci': { elevated: 200, high: 400 }
	},
	inland: {
		'E. coli': { elevated: 1_000, high: 2_000 },
		'intestinal enterococci': { elevated: 400, high: 800 }
	}
} as const;

interface SampleRisk {
	level: 'elevated' | 'high';
	label: string;
	value: number;
}

/**
 * Assess the latest sample against both parameters and return the worse result,
 * or null when the sample is clean or absent. Enterococci and E. coli have
 * different thresholds, so a clean E. coli reading does not clear a high
 * enterococci one.
 */
function worstSampleRisk(
	sample: RecentSample | null,
	waterType: 'coastal' | 'inland'
): SampleRisk | null {
	if (!sample) return null;
	const t = SAMPLE_THRESHOLDS[waterType];
	const params: Array<[string, number | undefined, { elevated: number; high: number }]> = [
		['E. coli', sample.eColi, t['E. coli']],
		['intestinal enterococci', sample.intestinalEnterococci, t['intestinal enterococci']]
	];
	let worst: SampleRisk | null = null;
	for (const [label, value, limits] of params) {
		if (value === undefined) continue;
		const level = value >= limits.high ? 'high' : value >= limits.elevated ? 'elevated' : null;
		if (!level) continue;
		// Promote to the more severe level. When both parameters reach the same
		// level we keep the first (E. coli), which is the more familiar figure to
		// report; the verdict is identical either way.
		if (!worst || (level === 'high' && worst.level === 'elevated')) {
			worst = { level, label, value };
		}
	}
	return worst;
}

/**
 * Band a single sample reading for one parameter against the water-type
 * thresholds. Shared with the trend sparkline so its colours match the verdict.
 */
export function sampleBand(
	value: number,
	parameter: 'E. coli' | 'intestinal enterococci',
	waterType: 'coastal' | 'inland' = 'coastal'
): 'low' | 'elevated' | 'high' {
	const limits = SAMPLE_THRESHOLDS[waterType][parameter];
	return value >= limits.high ? 'high' : value >= limits.elevated ? 'elevated' : 'low';
}

/** The "high" E. coli cut-off, used to scale the trend sparkline consistently. */
export function eColiScaleCeiling(waterType: 'coastal' | 'inland' = 'coastal'): number {
	return SAMPLE_THRESHOLDS[waterType]['E. coli'].high;
}

/**
 * Bathing season dates differ by country and there is no UK-wide season.
 * England and Wales run 15 May to 30 September under the Bathing Water
 * Regulations 2013. Scotland (SSI 2008/170) and Northern Ireland (SR 2008/241)
 * both run 1 June to 15 September, so the England dates overstate their season
 * by a fortnight at each end. Country is optional and defaults to the England
 * and Wales dates, which is what a caller with no location in hand wants.
 *
 * From 15 May 2026 the amended English regulations let ministers set a
 * site-specific season per bathing water. None is published per site in the
 * regulator feeds yet, so the national dates still stand; when one appears it
 * belongs on the location record rather than here.
 */
const SEASONS: Record<Country, { from: [number, number]; to: [number, number] }> = {
	England: { from: [4, 15], to: [8, 30] },
	Wales: { from: [4, 15], to: [8, 30] },
	Scotland: { from: [5, 1], to: [8, 15] },
	'Northern Ireland': { from: [5, 1], to: [8, 15] }
};

export function bathingSeasonActive(d: Date, country: Country = 'England'): boolean {
	const { from, to } = SEASONS[country] ?? SEASONS.England;
	const month = d.getUTCMonth();
	const day = d.getUTCDate();
	if (month < from[0] || month > to[0]) return false;
	if (month === from[0] && day < from[1]) return false;
	if (month === to[0] && day > to[1]) return false;
	return true;
}

const MONTHS = [
	'January',
	'February',
	'March',
	'April',
	'May',
	'June',
	'July',
	'August',
	'September',
	'October',
	'November',
	'December'
];

/** The season's opening and closing dates in words, for the page copy. */
export function seasonLabels(country: Country = 'England'): { opens: string; closes: string } {
	const { from, to } = SEASONS[country] ?? SEASONS.England;
	return {
		opens: `${from[1]} ${MONTHS[from[0]]}`,
		closes: `${to[1]} ${MONTHS[to[0]]}`
	};
}

function hoursSince(iso: string | undefined, now: Date): number | null {
	if (!iso) return null;
	const t = Date.parse(iso);
	if (Number.isNaN(t)) return null;
	return (now.getTime() - t) / 36e5;
}

function ongoingNearby(
	discharges: DischargeEvent[],
	withinMetres: number,
	now: Date
): DischargeEvent | null {
	for (const d of discharges) {
		if (d.ongoing && !isUnconfirmedOngoing(d, now) && d.distanceMetres <= withinMetres) return d;
	}
	return null;
}

function recentNearby(
	discharges: DischargeEvent[],
	withinMetres: number,
	maxAgeHours: number,
	now: Date
): DischargeEvent | null {
	for (const d of discharges) {
		if (d.distanceMetres > withinMetres) continue;
		const age = hoursSince(d.endedAt ?? d.startedAt, now);
		if (age === null) continue;
		if (age <= maxAgeHours) return d;
	}
	return null;
}

function fmtKm(m: number): string {
	const km = m / 1000;
	if (km < 1) return `${Math.round(m / 100) / 10}km`;
	return `${km.toFixed(km < 10 ? 1 : 0)}km`;
}

function fmtHours(h: number): string {
	if (h < 1) return 'in the last hour';
	if (h < 2) return 'an hour ago';
	if (h < 24) return `${Math.round(h)} hours ago`;
	const days = Math.round(h / 24);
	return days === 1 ? 'yesterday' : `${days} days ago`;
}

export function evaluateVerdict(
	inputs: VerdictInputs
): Omit<VerdictResult, 'fetchedAt' | 'dataAge'> {
	const { classification, latestSample, recentDischarges, rainfall24hMm, now } = inputs;
	const waterType = inputs.waterType ?? 'coastal';
	const rainMatters = inputs.rainImpacted !== false;
	const factors: VerdictFactor[] = [];
	const inSeason = bathingSeasonActive(now, inputs.country);
	// The regulator's profile keeps serving the last forecast of the season all
	// winter, so out of season it is dropped: a September "Normal" listed as a
	// positive factor in November, or a stale "Increased" cautioning until May.
	const riskForecast = inSeason ? inputs.riskForecast : null;

	const ongoing = ongoingNearby(recentDischarges, DISTANCE_RELEVANT_M, now);
	const stuck = recentDischarges.filter(
		(d) => isUnconfirmedOngoing(d, now) && d.distanceMetres <= DISTANCE_RELEVANT_M
	);
	const unconfirmed = stuck.find((d) => !isIgnoredOngoing(d, now));
	const ignored = unconfirmed ? undefined : stuck[0];
	const justFinished = recentNearby(
		recentDischarges.filter((d) => !d.ongoing),
		DISTANCE_RELEVANT_M,
		RECOVERY_WINDOW_HOURS,
		now
	);
	const recentWider = recentNearby(recentDischarges, DISTANCE_WIDER_M, RECENT_WINDOW_HOURS, now);
	const rain = rainfall24hMm ?? null;
	// An undated sample fails safe. The regulator profile can carry counts with no
	// date (parseSample in live/profile.ts admits `sampledAt: ''`), and a reading
	// we cannot date is far likelier to be current than a year old, so it keeps
	// deciding the verdict rather than being discarded as stale.
	const sampleAge = hoursSince(latestSample?.sampledAt, now);
	const sampleIsCurrent =
		latestSample !== null && (sampleAge === null || sampleAge <= SAMPLE_CURRENT_DAYS * 24);
	const sampleRisk = sampleIsCurrent ? worstSampleRisk(latestSample, waterType) : null;

	// The regulator's own reading, aged on the same window as a sample because it
	// is drawn from one.
	//
	// An undated reading is treated as stale, which is the opposite of how an
	// undated sample is handled, and deliberately so. An undated sample fails
	// safe because it keeps driving a No; an undated clean reading would fail
	// *open*, holding a site at Yes for ever on a reading of unknown age and
	// suppressing the caution that says no classification exists. Every DAERA row
	// carries a date today, so this costs nothing and closes the hole.
	const assessment = inputs.currentAssessment ?? null;
	const assessmentAge = hoursSince(assessment?.assessedAt, now);
	const assessmentIsCurrent =
		assessment !== null && assessmentAge !== null && assessmentAge <= SAMPLE_CURRENT_DAYS * 24;

	// Out of season the daily forecast and weekly sampling both stop. That is a
	// gap in the evidence, not a reason to doubt the water, so it is recorded as
	// a neutral factor rather than cautioning every clean site for seven months.
	// Discharges, rainfall and the annual classification all still apply. Pushed
	// before the hard-No returns so it appears on every verdict, not just Yes.
	if (!inSeason) {
		factors.push({
			label: SEASON_LABEL,
			value: `Closed until ${seasonLabels(inputs.country).opens}`,
			weight: 'neutral'
		});
	}

	// ---- Hard NO ----------------------------------------------------------
	if (ongoing) {
		factors.push({
			label: 'Sewage discharge in progress',
			value: `${fmtKm(ongoing.distanceMetres)} away${
				ongoing.receivingWater ? `, into ${ongoing.receivingWater}` : ''
			}`,
			weight: 'negative'
		});
		return {
			verdict: 'no',
			headline: 'No.',
			reason: `Sewage being discharged ${fmtKm(ongoing.distanceMetres)} away right now.`,
			factors: appendBaseFactors(
				factors,
				classification,
				riskForecast,
				rain,
				latestSample,
				waterType,
				assessment,
				now
			)
		};
	}
	if (justFinished) {
		const age = hoursSince(justFinished.endedAt, now) ?? 0;
		factors.push({
			label: 'Recent sewage discharge',
			value: `${fmtKm(justFinished.distanceMetres)} away, ${fmtHours(age)}`,
			weight: 'negative'
		});
		return {
			verdict: 'no',
			headline: 'No.',
			reason: `Sewage discharged ${fmtKm(justFinished.distanceMetres)} away ${fmtHours(age)}.`,
			factors: appendBaseFactors(
				factors,
				classification,
				riskForecast,
				rain,
				latestSample,
				waterType,
				assessment,
				now
			)
		};
	}
	if (classification === 'Closed') {
		return {
			verdict: 'no',
			headline: 'No.',
			reason: 'This bathing water is closed.',
			factors: appendBaseFactors(
				factors,
				classification,
				riskForecast,
				rain,
				latestSample,
				waterType,
				assessment,
				now
			)
		};
	}
	// Year-round, and before the classification checks, because this is advice
	// against bathing rather than a rating of the water. It is the strongest
	// thing a regulator says and it outranks anything else on the page. Not aged
	// out: a warning that lapses quietly is worse than one that is shown dated.
	if (assessment?.level === 'advised-against') {
		return {
			verdict: 'no',
			headline: 'No.',
			reason: 'The regulator advises against bathing here.',
			factors: appendBaseFactors(
				factors,
				classification,
				riskForecast,
				rain,
				latestSample,
				waterType,
				assessment,
				now
			)
		};
	}
	// Year-round. The classification is an annual rating of the water itself, so
	// it does not lapse on 30 September; only the advisory sign comes down.
	if (classification === 'Poor') {
		factors.push({
			label: 'Annual classification',
			value: 'Poor',
			weight: 'negative'
		});
		return {
			verdict: 'no',
			headline: 'No.',
			reason: inSeason
				? 'Annual classification is Poor and bathing is advised against.'
				: 'Rated Poor in the most recent annual classification.',
			factors: appendBaseFactors(
				factors,
				classification,
				riskForecast,
				rain,
				latestSample,
				waterType,
				assessment,
				now
			)
		};
	}
	if (sampleRisk?.level === 'high') {
		factors.push({
			label: `Latest ${sampleRisk.label}`,
			value: `${sampleRisk.value} cfu/100ml`,
			weight: 'negative'
		});
		return {
			verdict: 'no',
			headline: 'No.',
			reason: `Latest sample showed ${sampleRisk.value} ${sampleRisk.label} cfu/100ml.`,
			factors: appendBaseFactors(
				factors,
				classification,
				riskForecast,
				rain,
				latestSample,
				waterType,
				assessment,
				now
			)
		};
	}

	// ---- Caution ----------------------------------------------------------
	const cautions: string[] = [];

	if (recentWider) {
		const age = hoursSince(recentWider.endedAt ?? recentWider.startedAt, now) ?? 0;
		cautions.push(`Sewage discharge ${fmtKm(recentWider.distanceMetres)} away ${fmtHours(age)}.`);
		factors.push({
			label: 'Discharge nearby',
			value: `${fmtKm(recentWider.distanceMetres)} ${fmtHours(age)}`,
			weight: 'negative'
		});
	}
	// After recentWider, so a spill the feed has confirmed leads over a status
	// that has not moved in a week.
	if (unconfirmed) {
		const since = londonFullDate(unconfirmed.startedAt);
		cautions.push(
			`A storm overflow ${fmtKm(unconfirmed.distanceMetres)} away has been reported as discharging since ${since} and not updated by the water company.`
		);
		factors.push({
			label: 'Discharge reported, not updated',
			value: `${fmtKm(unconfirmed.distanceMetres)} away, since ${since}`,
			weight: 'negative'
		});
	}
	if (ignored) {
		factors.push({
			label: 'Discharge reported, not updated',
			value: `${fmtKm(ignored.distanceMetres)} away, since ${londonFullDate(ignored.startedAt)}, too old to count`,
			weight: 'neutral'
		});
	}
	if (riskForecast?.riskLevel === 'increased') {
		cautions.push('Pollution risk is raised today.');
		factors.push({
			label: 'Pollution risk forecast',
			value: 'Increased',
			weight: 'negative'
		});
	}
	if (rain !== null && rain >= HEAVY_RAIN_MM && rainMatters) {
		cautions.push(`${Math.round(rain)}mm rain in the last 24 hours.`);
		factors.push({
			label: 'Rainfall (24h)',
			value: `${Math.round(rain)}mm`,
			weight: 'negative'
		});
	} else if (rain !== null && rain >= NOTICEABLE_RAIN_MM && rainMatters) {
		cautions.push(`${Math.round(rain)}mm rain in the last 24 hours may have flushed pollution.`);
		factors.push({
			label: 'Rainfall (24h)',
			value: `${Math.round(rain)}mm`,
			weight: 'neutral'
		});
	}
	if (classification === 'Sufficient') {
		cautions.push('Annual classification is only Sufficient.');
	}
	// Deliberate: a current `satisfactory` reading does not caution, while a
	// Sufficient classification does. They are different claims. Sufficient means
	// the water sat at the minimum standard across up to four seasons, which is a
	// record worth flagging. DAERA's Satisfactory is this week's sample coming
	// back acceptable, on a three-value scale where it is the middle term rather
	// than a bare pass, so the regulator is saying today's water is fine.
	if (classification === 'New' || classification === 'Unknown') {
		if (assessmentIsCurrent) {
			// The regulator published a reading for this site within the last four
			// weeks. That is a live judgement on the water, so it stands in for the
			// classification rather than the page cautioning about a gap it filled.
			// The factor row itself is added by appendBaseFactors, so it appears on
			// every verdict rather than only on the paths that pass through here.
		} else if (assessment) {
			cautions.push(
				'No annual classification is published for this site and the last reading is out of date.'
			);
		} else {
			cautions.push('No verified classification for this site yet.');
		}
	}
	if (sampleRisk?.level === 'elevated') {
		cautions.push(`Latest ${sampleRisk.label} was elevated at ${sampleRisk.value} cfu/100ml.`);
		factors.push({
			label: `Latest ${sampleRisk.label}`,
			value: `${sampleRisk.value} cfu/100ml`,
			weight: 'negative'
		});
	}
	if (cautions.length > 0) {
		return {
			verdict: 'caution',
			headline: 'Caution.',
			reason: cautions[0],
			factors: appendBaseFactors(
				factors,
				classification,
				riskForecast,
				rain,
				latestSample,
				waterType,
				assessment,
				now
			)
		};
	}

	// ---- Yes --------------------------------------------------------------
	// Three wordings, because the reason must only claim checks that ran. With
	// no storm-overflow feed for the site there is nothing to say about sewage,
	// and out of season there is no daily forecast behind the answer either, so
	// each case leads with what it actually rests on.
	const unrated = classification === 'New' || classification === 'Unknown';
	const yesReason =
		unrated && assessmentIsCurrent && assessment
			? `The regulator's most recent reading here was ${assessment.label}.`
			: inputs.hasDischargeFeed === false
				? `Rated ${classification} in the latest annual classification.`
				: inSeason
					? `${classification === 'Excellent' ? 'Excellent' : 'Good'} water quality and no ${ignored ? 'confirmed sewage discharge' : 'sewage'} in the last 48 hours.`
					: `Rated ${classification} and no ${ignored ? 'confirmed sewage discharge nearby' : 'sewage discharged nearby'} in the last 48 hours.`;
	return {
		verdict: 'yes',
		headline: 'Yes.',
		reason: yesReason,
		factors: appendBaseFactors(
			factors,
			classification,
			riskForecast,
			rain,
			latestSample,
			waterType,
			assessment,
			now
		)
	};
}

const SEASON_LABEL = 'Bathing season';

function appendBaseFactors(
	existing: VerdictFactor[],
	classification: Classification,
	risk: RiskForecast | null,
	rain: number | null,
	sample: RecentSample | null,
	waterType: 'coastal' | 'inland',
	assessment: CurrentAssessment | null,
	now: Date
): VerdictFactor[] {
	const seen = new Set(existing.map((f) => f.label));
	const out = [...existing];
	const limits = SAMPLE_THRESHOLDS[waterType];
	// "Annual classification: Unknown" is noise where the regulator publishes no
	// classification at all. The regulator's own reading is the row that belongs
	// there instead, and it has already been added.
	const unclassified = classification === 'Unknown' || classification === 'New';
	if (!seen.has('Annual classification') && !(unclassified && assessment)) {
		out.push({
			label: 'Annual classification',
			value: classification,
			weight: classWeight(classification)
		});
	}
	// Sits where the classification row would be, so a site with no classification
	// still says something about water quality on every verdict: on a discharge
	// No, on a stale reading, and out of season, not only on the two paths that
	// happen to run through the caution branch. Dated, so an out-of-season
	// reading is never mistaken for this week's.
	const advice = assessment?.level === 'advised-against';
	const readingLabel = advice ? 'Regulator advice' : 'Latest regulator reading';
	if (assessment && unclassified && !seen.has(readingLabel)) {
		const age = hoursSince(assessment.assessedAt, now);
		const stale = age === null || age > SAMPLE_CURRENT_DAYS * 24;
		const when = assessment.assessedAt ? londonFullDate(assessment.assessedAt) : '';
		out.push({
			label: readingLabel,
			value: when ? `${assessment.label}, ${when}` : assessment.label,
			weight: advice ? 'negative' : stale || assessment.level !== 'good' ? 'neutral' : 'positive'
		});
	}
	if (risk && !seen.has('Pollution risk forecast')) {
		out.push({
			label: 'Pollution risk forecast',
			value:
				risk.riskLevel === 'normal'
					? 'Normal'
					: risk.riskLevel === 'increased'
						? 'Increased'
						: 'Not reported',
			weight: risk.riskLevel === 'increased' ? 'negative' : 'positive'
		});
	}
	if (rain !== null && !seen.has('Rainfall (24h)')) {
		out.push({
			label: 'Rainfall (24h)',
			value: `${Math.round(rain)}mm`,
			weight: rain >= NOTICEABLE_RAIN_MM ? 'neutral' : 'positive'
		});
	}
	// A sample past SAMPLE_CURRENT_DAYS no longer decides the verdict. A high
	// one stays negative as a visible warning, but a clean one goes neutral: a
	// September reading listed as a reason the water is fine in November is
	// reassurance the data cannot give. An undated one counts as current,
	// matching evaluateVerdict.
	const sampleAge = hoursSince(sample?.sampledAt, now);
	const sampleStale = sampleAge !== null && sampleAge > SAMPLE_CURRENT_DAYS * 24;
	const sampleWeight = (count: number, elevated: number): VerdictFactor['weight'] =>
		count >= elevated ? 'negative' : sampleStale ? 'neutral' : 'positive';
	if (sample?.eColi !== undefined && !seen.has('Latest E. coli')) {
		out.push({
			label: 'Latest E. coli',
			value: `${sample.eColi} cfu/100ml`,
			weight: sampleWeight(sample.eColi, limits['E. coli'].elevated)
		});
	}
	if (sample?.intestinalEnterococci !== undefined && !seen.has('Latest intestinal enterococci')) {
		out.push({
			label: 'Latest intestinal enterococci',
			value: `${sample.intestinalEnterococci} cfu/100ml`,
			weight: sampleWeight(sample.intestinalEnterococci, limits['intestinal enterococci'].elevated)
		});
	}
	// The branch that decided the verdict pushed its factor first, so it already
	// leads. The season row is the exception: it is pushed before every branch
	// so it reaches every verdict, and out of season it sat above the spill that
	// made a beach a No. It decides nothing, so it goes last. Stable sort.
	return out.sort((a, b) => Number(a.label === SEASON_LABEL) - Number(b.label === SEASON_LABEL));
}

function classWeight(c: Classification): VerdictFactor['weight'] {
	switch (c) {
		case 'Excellent':
		case 'Good':
			return 'positive';
		case 'Sufficient':
		case 'New':
		case 'Unknown':
			return 'neutral';
		case 'Poor':
		case 'Closed':
			return 'negative';
	}
}

export function emptyVerdict(reason: string, now: Date): VerdictResult {
	return {
		verdict: 'caution',
		headline: 'Hard to say.',
		reason,
		factors: [],
		fetchedAt: now.toISOString(),
		dataAge: 'unavailable'
	};
}

export function decideAt(
	inputs: VerdictInputs,
	dataAge: VerdictResult['dataAge'] = 'fresh'
): VerdictResult {
	const decided = evaluateVerdict(inputs);
	return {
		...decided,
		fetchedAt: inputs.now.toISOString(),
		dataAge
	};
}

export const _internals = {
	DISTANCE_NEARBY_M,
	DISTANCE_RELEVANT_M,
	DISTANCE_WIDER_M,
	HEAVY_RAIN_MM,
	NOTICEABLE_RAIN_MM,
	SAMPLE_CURRENT_DAYS,
	SAMPLE_THRESHOLDS
};

export type { Verdict };
