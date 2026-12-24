<script lang="ts">
	import { fade, slide } from 'svelte/transition';
	import { cubicOut } from 'svelte/easing';
	import AlertSignup from '#lib/components/AlertSignup.svelte';
	import ClassificationHistory from '#lib/components/ClassificationHistory.svelte';
	import DischargeList from '#lib/components/DischargeList.svelte';
	import FactorList from '#lib/components/FactorList.svelte';
	import LocationCard from '#lib/components/LocationCard.svelte';
	import SampleHistory from '#lib/components/SampleHistory.svelte';
	import SaveButton from '#lib/components/SaveButton.svelte';
	import SampleSummary from '#lib/components/SampleSummary.svelte';
	import SpillHistory from '#lib/components/SpillHistory.svelte';
	import SupportNote from '#lib/components/SupportNote.svelte';
	import TideTimes from '#lib/components/TideTimes.svelte';
	import Verdict from '#lib/components/Verdict.svelte';
	import WaterTemperature from '#lib/components/WaterTemperature.svelte';
	import { findNearestSlim } from '#lib/data/search-index.ts';
	import type { RecentSample } from '#lib/data/types.ts';
	import { comparableSpillYears } from '#lib/data/spill-history.ts';
	import { coverageNotice, hasLiveSignals } from '#lib/live/coverage.ts';
	import { buildFaq } from '#lib/seo/faq.ts';
	import { safeJsonLd } from '#lib/seo/jsonLd.ts';
	import {
		londonClock,
		londonDayAndMonth,
		londonFullDate,
		londonIsoDateTime,
		newestTimestamp
	} from '#lib/util/time.ts';
	import { bathingSeasonActive, isUnconfirmedOngoing, seasonLabels } from '#lib/verdict/engine.ts';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	let location = $derived(data.location);

	// The verdict is built on the server and cached for five minutes, so the page ships
	// with today's real answer already in place. No client-side swap.
	let live = $derived(data.live);

	// The sample-history sparkline reads the rate-limited regulator sample host,
	// so it stays deferred to after paint rather than holding up the verdict.
	// Sea temperature and the tide are server-rendered, so a crawler sees them.
	// The effect re-runs on the location id so SPA navigation reissues the fetch
	// and abandons the previous one.
	let enrichment = $state<{ sampleHistory: RecentSample[] } | null>(null);
	let sampleHistory = $derived(enrichment?.sampleHistory ?? []);
	let seaTemperatureC = $derived(live.seaTemperatureC);
	let tide = $derived(live.tide);

	$effect(() => {
		const id = data.location.id;
		enrichment = null;
		const controller = new AbortController();

		fetch(`/api/enrichment/${id}`, { signal: controller.signal })
			.then((r) => (r.ok ? r.json() : null))
			.then((fresh) => {
				if (fresh) enrichment = fresh;
			})
			.catch(() => {
				// Decoration only, so a failure just leaves this section hidden.
			});

		return () => controller.abort();
	});

	let factorSignature = $derived(
		live.verdict.factors.map((f) => `${f.label}=${f.value}`).join('|')
	);

	// England and Wales expose live daily forecasts, samples and storm-overflow
	// feeds. Scotland has SEPA's daily prediction and nothing else; Northern
	// Ireland has neither, so its verdict rests on the annual classification and
	// we say so rather than implying we checked feeds that do not exist.
	// coverageNotice decides which of those the page states, as one value, so two
	// branches can never make contradictory claims about the same site.
	let liveSignals = $derived(hasLiveSignals(location.country));
	let coverage = $derived(coverageNotice(live));
	// DAERA's own word for its latest reading, with the date it was taken, so an
	// out-of-season reading is never mistaken for this week's.
	let assessment = $derived(location.currentAssessment ?? null);
	let assessedLabel = $derived(
		assessment
			? assessment.assessedAt
				? `${assessment.label}, taken ${londonFullDate(assessment.assessedAt)}`
				: assessment.label
			: ''
	);

	// Derived from the same clock the verdict was decided on, so the page never
	// explains a season the verdict did not apply.
	let inSeason = $derived(bathingSeasonActive(new Date(live.verdict.fetchedAt), location.country));
	let season = $derived(seasonLabels(location.country));
	let history = $derived(location.classificationHistory ?? []);
	let nearby = $derived(
		findNearestSlim({ lat: location.lat, lon: location.lon }, 5)
			.map((r) => r.location)
			.filter((l) => l.id !== location.id)
			.slice(0, 4)
	);

	// Search asks this three ways: "X water quality" (about half of all
	// impressions), "is X safe to swim" (a fifth) and "can you swim at X". The
	// title carries the first two phrasings, the FAQ below carries the third.
	let metaTitle = $derived(
		`${location.name} water quality. Safe to swim? ${
			live.verdict.verdict === 'yes' ? 'Yes' : live.verdict.verdict === 'caution' ? 'Caution' : 'No'
		}.`
	);

	let verdictSentence = $derived(`${live.verdict.headline} ${live.verdict.reason}`);

	// The demand behind this page is explicitly time-bound ("...water quality
	// today"), so the snippet leads with when the check ran. The tail is kept
	// short enough that the location name still lands inside the roughly 155
	// characters Google renders, rather than being the first thing cut.
	let checkedLabel = $derived(
		londonClock(live.verdict.fetchedAt) &&
			`${londonClock(live.verdict.fetchedAt)} on ${londonDayAndMonth(live.verdict.fetchedAt)}`
	);
	// The figure is what wins the click on "X sea temperature", the demand that
	// grows as the water gets colder. It goes after the name, so on a long
	// verdict it is the part Google cuts rather than the name.
	let seaLabel = $derived(seaTemperatureC != null ? ` Sea ${seaTemperatureC.toFixed(1)}°C.` : '');
	let metaDescription = $derived(
		checkedLabel
			? `Checked ${checkedLabel}. ${verdictSentence} Live sewage alerts and bacteria readings for ${location.name}.${seaLabel}`
			: `${verdictSentence}${seaLabel}`
	);

	// Built server-side from the same payload as the verdict, and suppressed
	// when the live fetch failed: "try again in a few minutes" is incoherent
	// inside cached structured data a crawler reads.
	let faq = $derived(live.verdict.dataAge === 'unavailable' ? [] : buildFaq(live));

	let faqLd = $derived({
		'@context': 'https://schema.org',
		'@type': 'FAQPage',
		mainEntity: faq.map((item) => ({
			'@type': 'Question',
			name: item.question,
			acceptedAnswer: { '@type': 'Answer', text: item.answer }
		}))
	});

	// Where the EA attributes overflows to this bathing water the section is its
	// spill record, and the heading dates the series actually shown. Where it
	// does not, all we have is what sits within ten kilometres, which is not
	// this beach's record and must not be headed as though it were.
	let spillYears = $derived(
		(() => {
			const shown = comparableSpillYears(data.spillHistory?.attributed ?? []);
			if (shown.length === 0) return '';
			const years = shown.map((entry) => entry.year);
			const first = Math.min(...years);
			const last = Math.max(...years);
			return first === last ? `${first}` : `${first} to ${last}`;
		})()
	);
	// Named in the sources list, because five-year totals on a page whose
	// premise is "today" need to say plainly that they are an annual return.
	const spillMeta = $derived(data.spillMeta);
	let spillHeading = $derived(
		spillYears ? `Sewage spills, ${spillYears}` : 'Storm overflows nearby'
	);

	let placeId = $derived(`https://isitsafetoswim.com/swim/${location.slug}#place`);

	let contentModifiedAt = $derived(
		newestTimestamp(
			[
				live.latestSample?.sampledAt,
				// A discharge still running is a claim about now, not about when it
				// started, or a spill ongoing since September dates the page to then.
				...live.recentDischarges.flatMap((d) =>
					d.ongoing && !isUnconfirmedOngoing(d, new Date(live.verdict.fetchedAt))
						? [live.verdict.fetchedAt]
						: [d.startedAt, d.endedAt]
				)
			],
			live.verdict.fetchedAt
		)
	);

	// dateModified belongs on a CreativeWork, not a Place, so the freshness
	// signal rides on a WebPage that references the Place by id rather than
	// restating it as a second, emptier node.
	let pageLd = $derived({
		'@context': 'https://schema.org',
		'@type': 'WebPage',
		'@id': `https://isitsafetoswim.com/swim/${location.slug}`,
		url: `https://isitsafetoswim.com/swim/${location.slug}`,
		name: metaTitle,
		description: verdictSentence,
		dateModified: londonIsoDateTime(contentModifiedAt),
		inLanguage: 'en-GB',
		about: { '@id': placeId },
		isPartOf: {
			'@type': 'WebSite',
			'@id': 'https://isitsafetoswim.com/#website',
			name: 'Is it safe to swim?',
			url: 'https://isitsafetoswim.com/'
		}
	});

	let jsonLd = $derived({
		'@context': 'https://schema.org',
		'@type': 'Place',
		'@id': placeId,
		name: location.name,
		address: {
			'@type': 'PostalAddress',
			addressLocality: location.region,
			addressCountry: countryToCode(location.country)
		},
		geo: {
			'@type': 'GeoCoordinates',
			latitude: location.lat,
			longitude: location.lon
		},
		additionalProperty: [
			{
				'@type': 'PropertyValue',
				name: 'Annual classification',
				value: live.classification
			},
			{
				'@type': 'PropertyValue',
				name: 'Current verdict',
				value: verdictSentence
			}
		]
	});

	let breadcrumbLd = $derived({
		'@context': 'https://schema.org',
		'@type': 'BreadcrumbList',
		itemListElement: [
			{
				'@type': 'ListItem',
				position: 1,
				name: 'All bathing waters',
				item: 'https://isitsafetoswim.com/'
			},
			{
				'@type': 'ListItem',
				position: 2,
				name: location.name,
				item: `https://isitsafetoswim.com/swim/${location.slug}`
			}
		]
	});

	function countryToCode(c: string): string {
		switch (c) {
			case 'England':
				return 'GB-ENG';
			case 'Wales':
				return 'GB-WLS';
			case 'Scotland':
				return 'GB-SCT';
			case 'Northern Ireland':
				return 'GB-NIR';
			default:
				return 'GB';
		}
	}
</script>

<svelte:head>
	<title>{metaTitle}</title>
	<meta name="description" content={metaDescription} />
	<meta property="og:title" content={metaTitle} />
	<meta property="og:description" content={metaDescription} />
	<meta property="og:type" content="website" />
	<meta property="og:image" content={`https://isitsafetoswim.com/og/swim/${location.slug}.png`} />
	<meta property="og:image:width" content="1200" />
	<meta property="og:image:height" content="630" />
	<meta property="og:url" content={`https://isitsafetoswim.com/swim/${location.slug}`} />
	<meta name="twitter:card" content="summary_large_image" />
	<link rel="canonical" href={`https://isitsafetoswim.com/swim/${location.slug}`} />
	{@html `<script type="application/ld+json">${safeJsonLd(faq.length > 0 ? [pageLd, jsonLd, breadcrumbLd, faqLd] : [pageLd, jsonLd, breadcrumbLd])}</script>`}
</svelte:head>

<article class="page">
	<div class="container">
		<p class="back"><a href="/">← All bathing waters</a></p>

		<Verdict
			verdict={live.verdict}
			locationName={location.name}
			country={location.country}
			region={location.region}
			{seaTemperatureC}
		/>

		<SaveButton id={location.id} />

		<section class="block" aria-labelledby="why">
			<h2 id="why">Why this verdict</h2>
			{#key factorSignature}
				<div in:fade={{ duration: 240, easing: cubicOut }}>
					<FactorList factors={live.verdict.factors} />
				</div>
			{/key}
		</section>

		{#if coverage !== 'full' && coverage !== 'quiet'}
			<section
				class="block"
				aria-labelledby="coverage"
				in:slide={{ duration: 280, delay: 200, easing: cubicOut }}
			>
				<h2 id="coverage" class="muted-h">Coverage for this site</h2>
				{#if coverage === 'sepa-forecast'}
					<p class="muted">
						Today's pollution-risk prediction comes from SEPA, which publishes one during the
						bathing season for the Scottish beaches that carry an electronic sign. SEPA
						publishes no live storm-overflow feed and no per-site sample readings, so the
						rest of this verdict rests on the annual classification.
					</p>
				{:else if coverage === 'sepa-none'}
					<p class="muted">
						SEPA publishes a daily pollution-risk prediction during the bathing season for
						the Scottish beaches that carry an electronic sign. None is showing for this
						site right now. SEPA publishes no live storm-overflow feed and no per-site
						sample readings, so this verdict reflects the most recent annual
						classification.
					</p>
				{:else}
					<p class="muted">
						DAERA publishes no annual classification for Northern Ireland's bathing waters. It
						publishes a weekly water-quality indicator instead.
						{#if assessedLabel}
							The most recent reading here was {assessedLabel}.
						{/if}
						{#if coverage === 'daera-forecast'}
							Today's pollution-risk prediction also comes from DAERA, which runs one for
							six Northern Irish sites.
						{:else}
							DAERA runs a daily pollution-risk prediction for six Northern Irish sites.
							None is showing for this site right now.
						{/if}
						There is no live storm-overflow feed for Northern Ireland.
					</p>
				{/if}
			</section>
		{:else if coverage === 'quiet'}
			<section
				class="block"
				aria-labelledby="all-clear"
				in:slide={{ duration: 280, delay: 200, easing: cubicOut }}
			>
				<h2 id="all-clear" class="muted-h">No recent activity</h2>
				<p class="muted">
					No storm-overflow discharges in the last 48 hours within ten kilometres of this
					bathing water and no fresh sample yet.
				</p>
			</section>
		{:else}
			{#if live.recentDischarges.length > 0}
				<section
					class="block"
					aria-labelledby="discharges"
					in:slide={{ duration: 280, delay: 200, easing: cubicOut }}
				>
					<h2 id="discharges">Recent sewage discharges nearby</h2>
					<p class="muted">
						Storm overflows operated by {live.dischargeMap?.label ??
							location.sewerageUndertaker ??
							'the local water company'} within ten kilometres, running now or finished in the last 48
						hours.
					</p>
					<DischargeList discharges={live.recentDischarges} now={new Date(live.verdict.fetchedAt)} />
					{#if live.dischargeMap}
						<p class="more">
							<a href={live.dischargeMap.url} rel="nofollow noopener" target="_blank">
								See {live.dischargeMap.label}'s own storm-overflow map<span
									class="sr-only"> (opens in a new tab)</span
								> →
							</a>
						</p>
					{/if}
					<p class="more">
						<a href="/spills">See every spill happening now across the UK →</a>
					</p>
				</section>
			{/if}

			{#if live.latestSample}
				<section
					class="block"
					aria-labelledby="sample"
					in:slide={{ duration: 280, delay: 200, easing: cubicOut }}
				>
					<h2 id="sample">Latest bacteria reading</h2>
					<SampleSummary sample={live.latestSample} />
					{#if sampleHistory.length > 0}
						<SampleHistory samples={sampleHistory} waterType={location.waterType} />
					{/if}
					<p class="muted small">
						{#if inSeason}
							The regulator samples weekly during the bathing season.
						{:else}
							This is the most recent reading. Sampling resumes on {season.opens}.
						{/if}
						E. coli and intestinal enterococci are the indicator organisms used in the
						official classification.
					</p>
				</section>
			{/if}
		{/if}

		{#if !inSeason}
			<section class="block" aria-labelledby="out-of-season">
				<h2 id="out-of-season" class="muted-h">Out of season</h2>
				<p class="muted">
					{#if liveSignals || location.country === 'Scotland'}
						Weekly sampling and the daily pollution-risk forecast pause on {season.closes}
						and resume on {season.opens}.
					{:else}
						Weekly sampling pauses on {season.closes} and resumes on {season.opens}.
					{/if}
					{#if liveSignals}
						This verdict rests on the annual classification, live storm-overflow data and
						rainfall in the last 24 hours.
					{:else if location.country === 'Scotland'}
						This verdict rests on the annual classification. SEPA's daily prediction runs
						only during the season and only at the beaches with an electronic sign.
					{:else}
						DAERA publishes no annual classification, so out of season this page has only
						its last weekly reading, shown with the date it was taken.
					{/if}
				</p>
				{#if liveSignals}
					<p class="muted">
						Storm overflows are driven by rain, so they spill more in autumn and winter than
						in summer.
						<!-- The discharge list above already carries this link. -->
						{#if !(coverage === 'full' && live.recentDischarges.length > 0)}
							<a href="/spills">See every spill happening now across the UK</a>.
						{/if}
					</p>
				{/if}
			</section>
		{/if}

		<section class="block" aria-labelledby="alerts">
			<h2 id="alerts">
				{live.verdict.verdict === 'no' ? 'Get an email when this clears' : 'Get an email if it turns to No'}
			</h2>
			<AlertSignup id={location.id} name={location.name} />
		</section>

		{#if seaTemperatureC != null}
			<section class="block" aria-labelledby="temperature">
				<h2 id="temperature" class="muted-h">Water temperature</h2>
				<WaterTemperature celsius={seaTemperatureC} week={live.seaTemperatureWeek} />
			</section>
		{/if}

		{#if tide}
			<section class="block" aria-labelledby="tide">
				<h2 id="tide" class="muted-h">Tide</h2>
				<TideTimes {tide} />
			</section>
		{/if}

		{#if history.length > 1}
			<section class="block" aria-labelledby="record">
				<h2 id="record">
					Classification record, {history[0].year} to {history[history.length - 1].year}
				</h2>
				<ClassificationHistory {history} locationName={location.name} />
				<p class="muted small">
					The regulator republishes this every November as a percentile over readings from up to
					four bathing seasons, so it describes the water's record rather than today. No
					classification was made for 2020, when the pandemic cut the bathing season short.
				</p>
			</section>
		{/if}

		{#if data.spillHistory}
			<section class="block" aria-labelledby="spill-history">
				<h2 id="spill-history">{spillHeading}</h2>
				<SpillHistory record={data.spillHistory} locationName={location.name} />
				{#if data.hub.leaguePath}
					<p class="more">
						<a href={data.hub.leaguePath}>
							See the worst beaches for sewage in {data.hub.name} →
						</a>
					</p>
				{/if}
			</section>
		{/if}

		{#if faq.length > 0}
			<section class="block" aria-labelledby="faq">
				<h2 id="faq">Common questions</h2>
				<dl class="faq">
					{#each faq as item (item.question)}
						<dt>{item.question}</dt>
						<dd>{item.answer}</dd>
					{/each}
				</dl>
			</section>
		{/if}

		<section class="block" aria-labelledby="source">
			<h2 id="source">Where this data comes from</h2>
			<ul class="muted source">
				{#each live.attribution as line (line)}
					<li>{line}</li>
				{/each}
				{#if data.spillHistory}
					<li>
						Spill counts from the {spillMeta.source}, {spillMeta.years[0]} to
						{spillMeta.years[spillMeta.years.length - 1]}, published annually.
					</li>
				{/if}
				<li>
					<a href={location.source.profileUrl} rel="external">View the regulator's full profile</a>
				</li>
			</ul>
		</section>

		{#if nearby.length > 0}
			<section class="block" aria-labelledby="nearby">
				<h2 id="nearby">Other beaches nearby</h2>
				<div class="card-grid">
					{#each nearby as n (n.id)}
						<LocationCard location={n} />
					{/each}
				</div>
			</section>
		{/if}

		<p class="more">
			<a href={`/beaches/${data.hub.slug}`}>Cleanest beaches in {data.hub.name} →</a>
		</p>

		<SupportNote />
	</div>
</article>

<style>
	.page {
		padding-block: var(--space-6) var(--space-7);
	}

	.back {
		margin: 0 0 var(--space-4);
		font-size: var(--text-sm);
	}

	.back a {
		text-decoration: none;
	}

	.more {
		margin: var(--space-6) 0 0;
		font-size: var(--text-sm);
	}

	.more a {
		text-decoration: none;
	}

	.block {
		padding-block: var(--space-6);
		border-bottom: var(--rule-weight) solid var(--rule);
	}

	.block:last-of-type {
		border-bottom: none;
	}

	.block h2 {
		font-size: var(--text-xl);
		margin-bottom: var(--space-4);
	}

	.muted-h {
		color: var(--ink-soft);
		font-size: var(--text-lg) !important;
		font-weight: 500;
	}

	.small {
		font-size: var(--text-sm);
		margin-top: var(--space-3);
	}

	.source {
		list-style: none;
		padding: 0;
		margin: 0;
		display: grid;
		gap: var(--space-2);
		font-size: var(--text-sm);
	}

	.card-grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
		gap: var(--space-4);
	}

	.faq {
		margin: 0;
	}

	.faq dt {
		font-family: var(--font-serif);
		font-size: var(--text-lg);
		margin-bottom: var(--space-2);
	}

	.faq dd {
		margin: 0 0 var(--space-4);
		color: var(--ink-soft);
		max-width: 60ch;
	}

	.faq dd:last-child {
		margin-bottom: 0;
	}
</style>
