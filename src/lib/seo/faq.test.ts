import { describe, expect, it } from 'vitest';
import type { DischargeEvent, LiveLocationData, RecentSample } from '#lib/data/types.ts';
import { buildFaq } from './faq';

const NOW = '2026-07-15T10:00:00Z';

function base(): LiveLocationData {
	return {
		location: {
			id: 'ea-1',
			slug: 'somewhere',
			name: 'Somewhere',
			country: 'England',
			lat: 50,
			lon: -1,
			classification: 'Excellent',
			source: { api: 'ea', sourceId: '1' }
		},
		classification: 'Excellent',
		latestSample: null,
		riskForecast: null,
		recentDischarges: [],
		dischargeMap: null,
		hasDischargeFeed: true,
		rainfall24hMm: 0,
		sampleHistory: [],
		seaTemperatureC: null,
		seaTemperatureWeek: [],
		tide: null,
		verdict: {
			verdict: 'yes',
			headline: 'Yes.',
			reason: 'Excellent water quality and no sewage in the last 48 hours.',
			factors: [],
			fetchedAt: NOW,
			dataAge: 'fresh'
		},
		attribution: []
	};
}

function live(partial: Partial<LiveLocationData> = {}): LiveLocationData {
	return { ...base(), ...partial };
}

function sewage(data: LiveLocationData): string {
	return buildFaq(data)[2].answer;
}

function quality(data: LiveLocationData): string {
	return buildFaq(data)[1].answer;
}

function discharge(partial: Partial<DischargeEvent> = {}): DischargeEvent {
	return {
		outfallName: 'Outfall A',
		distanceMetres: 1500,
		startedAt: '2026-07-15T08:00:00Z',
		ongoing: false,
		...partial
	};
}

describe('sewage answer', () => {
	// The regression that prompted this module: fetchRecentDischarges returns []
	// both when it looked and found nothing and when there was no feed to look
	// at, and every site outside England is the latter.
	it('never claims an all-clear when there is no feed for the site', () => {
		const answer = sewage(live({ hasDischargeFeed: false }));
		expect(answer).toMatch(/do not have a live storm-overflow feed/i);
		expect(answer).not.toMatch(/^No\./);
		expect(answer).not.toMatch(/No storm overflow within/);
	});

	it('claims the all-clear only when a feed was actually available', () => {
		expect(sewage(live({ hasDischargeFeed: true, recentDischarges: [] }))).toBe(
			'No. No storm overflow within ten kilometres of Somewhere has discharged in the last 48 hours.'
		);
	});

	it('counts a finished discharge as being in the last 48 hours', () => {
		expect(sewage(live({ recentDischarges: [discharge()] }))).toBe(
			'Yes. 1 storm overflow within ten kilometres of Somewhere: 1 in the last 48 hours.'
		);
	});

	// An ongoing spill is retained however long ago it started, so calling it
	// "in the last 48 hours" would misdate one that began a week ago.
	it('reports an ongoing discharge as happening now, not as recent', () => {
		const answer = sewage(live({ recentDischarges: [discharge({ ongoing: true })] }));
		expect(answer).toBe(
			'Yes. 1 storm overflow within ten kilometres of Somewhere: 1 discharging now.'
		);
		expect(answer).not.toMatch(/in the last 48 hours/);
	});

	it('separates ongoing from finished when both are present', () => {
		const answer = sewage(
			live({ recentDischarges: [discharge({ ongoing: true }), discharge(), discharge()] })
		);
		expect(answer).toBe(
			'Yes. 3 storm overflows within ten kilometres of Somewhere: 1 discharging now and 2 in the last 48 hours.'
		);
	});
});

describe('water quality answer', () => {
	function sample(partial: Partial<RecentSample>): RecentSample {
		return { sampledAt: '2026-07-10T09:00:00Z', ...partial };
	}

	it('attaches the unit to every reading, not just the last', () => {
		const answer = quality(live({ latestSample: sample({ eColi: 10, intestinalEnterococci: 13 }) }));
		expect(answer).toContain('10 cfu/100ml of E. coli and 13 cfu/100ml of intestinal enterococci');
	});

	it('handles a sample carrying only one parameter', () => {
		expect(quality(live({ latestSample: sample({ eColi: 10 }) }))).toContain(
			'showed 10 cfu/100ml of E. coli.'
		);
	});

	it('omits the sample clause entirely when it carries no readings', () => {
		expect(quality(live({ latestSample: sample({}) }))).not.toMatch(/most recent sample/);
	});

	it('drops the date rather than emitting a dangling comma when it is unusable', () => {
		const answer = quality(live({ latestSample: { sampledAt: '', eColi: 10 } }));
		expect(answer).toContain('The most recent sample showed');
		expect(answer).not.toContain(', taken ,');
	});

	// Without this the page can show "Yes." above a reading well over the No
	// threshold, with nothing saying the reading is months old.
	it('says so when a reading is too old to drive the verdict', () => {
		const answer = quality(
			live({ latestSample: { sampledAt: '2025-09-20T09:00:00Z', eColi: 1900 } })
		);
		expect(answer).toMatch(/too old to drive the verdict/);
	});

	it('does not add the caveat to a current reading', () => {
		expect(quality(live({ latestSample: sample({ eColi: 10 }) }))).not.toMatch(/too old/);
	});

	it('does not call an undated reading stale, matching the engine', () => {
		expect(quality(live({ latestSample: { sampledAt: '', eColi: 10 } }))).not.toMatch(/too old/);
	});

	it('claims no classification for New and Unknown rather than inventing one', () => {
		for (const classification of ['New', 'Unknown'] as const) {
			expect(quality(live({ classification }))).toMatch(/hold no annual classification/);
		}
	});

	// classify() folds "decommissioned" into Closed, so this must not assert a
	// present-tense closure to bathers.
	it('does not assert a present-tense closure for Closed', () => {
		const answer = quality(live({ classification: 'Closed' }));
		expect(answer).toBe('Somewhere is no longer listed as an open bathing water.');
	});
});

describe('buildFaq', () => {
	it('asks the three phrasings search actually uses', () => {
		expect(buildFaq(live()).map((f) => f.question)).toEqual([
			'Can you swim at Somewhere?',
			'What is the water quality like at Somewhere?',
			'Has there been sewage at Somewhere recently?'
		]);
	});

	it('asks the sea temperature only when there is a reading', () => {
		expect(buildFaq(live())).toHaveLength(3);
		const item = buildFaq(live({ seaTemperatureC: 8.44 }))[3];
		expect(item.question).toBe('What is the sea temperature at Somewhere?');
		expect(item.answer).toMatch(/^About 8\.4°C, which is very cold\. High cold-water shock risk\./);
		expect(item.answer).toContain('modelled sea surface temperature when checked on 15 July 2026');
	});

	it('adds no shock warning to warm water', () => {
		const answer = buildFaq(live({ seaTemperatureC: 19 }))[3].answer;
		expect(answer).toMatch(/^About 19\.0°C, which is mild\. This is the modelled/);
	});

	it('gives every question a non-empty answer', () => {
		for (const item of buildFaq(live({ hasDischargeFeed: false, classification: 'Unknown' }))) {
			expect(item.answer.trim().length).toBeGreaterThan(0);
		}
	});
});

describe('classification dating', () => {
	it('names the season the classification was awarded for', () => {
		const answer = buildFaq(live({ location: { ...base().location, classificationYear: 2025 } }))[1]
			.answer;
		expect(answer).toContain("regulator's 2025 annual classification");
	});

	it('says when the rating went up', () => {
		const answer = buildFaq(
			live({
				location: { ...base().location, classificationYear: 2025, previousClassification: 'Good' }
			})
		)[1].answer;
		expect(answer).toContain('up from Good the season before');
	});

	it('says when the rating went down', () => {
		const answer = buildFaq(
			live({
				classification: 'Sufficient',
				location: {
					...base().location,
					classification: 'Sufficient',
					classificationYear: 2025,
					previousClassification: 'Excellent'
				}
			})
		)[1].answer;
		expect(answer).toContain('down from Excellent the season before');
	});

	it('says nothing about a move when the rating held', () => {
		const answer = buildFaq(
			live({
				location: {
					...base().location,
					classificationYear: 2025,
					previousClassification: 'Excellent'
				}
			})
		)[1].answer;
		expect(answer).not.toContain('season before');
	});

	it('falls back to "latest" with no year on record', () => {
		const answer = buildFaq(live())[1].answer;
		expect(answer).toContain('latest annual classification');
	});

	it('never calls a closure a downgrade', () => {
		// Closed is a status, not a worse rating, and it has its own sentence.
		const answer = buildFaq(
			live({
				classification: 'Closed',
				location: {
					...base().location,
					classification: 'Closed',
					classificationYear: 2025,
					previousClassification: 'Excellent'
				}
			})
		)[1].answer;
		expect(answer).not.toContain('down from');
	});
});

describe('Northern Ireland, where no classification is published', () => {
	function ni(partial: Partial<LiveLocationData> = {}): LiveLocationData {
		const b = base();
		return {
			...b,
			classification: 'Unknown',
			location: {
				...b.location,
				country: 'Northern Ireland',
				classification: 'Unknown',
				source: { api: 'daera', sourceId: '30003' }
			},
			...partial
		};
	}

	it('never claims a site is rated every season', () => {
		// DAERA publishes no annual classification, so this had been telling 33
		// pages they carried a rating that does not exist.
		const answer = buildFaq(
			ni({
				location: {
					...ni().location,
					currentAssessment: { level: 'good', label: 'Excellent' }
				}
			})
		)[0].answer;
		expect(answer).not.toContain('rated every season');
		expect(answer).toContain('samples it through the bathing season');
	});

	it('reports the regulator reading rather than an absent classification', () => {
		const answer = buildFaq(
			ni({
				location: {
					...ni().location,
					currentAssessment: {
						level: 'good',
						label: 'Excellent',
						assessedAt: '2026-08-28T08:27:00Z'
					}
				}
			})
		)[1].answer;
		expect(answer).toContain('No annual classification is published');
		expect(answer).toContain('Excellent');
		expect(answer).toContain('28 August 2026');
	});

	it('leads with the warning where the regulator advises against bathing', () => {
		const answer = buildFaq(
			ni({
				location: {
					...ni().location,
					currentAssessment: { level: 'advised-against', label: 'Advised against bathing' }
				}
			})
		)[1].answer;
		expect(answer).toContain('advises against bathing');
	});

	it('still says we hold nothing when there is no reading either', () => {
		expect(buildFaq(ni())[1].answer).toContain('We hold no annual classification');
	});
});
