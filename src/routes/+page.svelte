<script lang="ts">
	import LocationCard from '#lib/components/LocationCard.svelte';
	import NearMeButton from '#lib/components/NearMeButton.svelte';
	import SearchBox from '#lib/components/SearchBox.svelte';
	import { onMount } from 'svelte';
	import { today } from '#lib/map/today.svelte.ts';
	import { loadSaved, saved } from '#lib/saved/saved.svelte.ts';
	import { safeJsonLd } from '#lib/seo/jsonLd.ts';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	// Prerendered, so the cards only gain today's verdict after hydration.
	let showingVerdicts = $derived(data.featured.some((l) => today.colours[l.id]));

	// Read from this browser after hydration. An id the catalogue no longer
	// holds (a de-designated site) is skipped rather than shown as a dead card.
	onMount(loadSaved);
	let byId = $derived(new Map(data.searchIndex.map((l) => [l.id, l])));
	let yours = $derived(saved.ids.flatMap((id) => byId.get(id) ?? []));
	let showingYourVerdicts = $derived(yours.some((l) => today.colours[l.id]));

	const structuredData = [
		{
			'@context': 'https://schema.org',
			'@type': 'WebSite',
			name: 'Is it safe to swim?',
			url: 'https://isitsafetoswim.com/'
		},
		{
			'@context': 'https://schema.org',
			'@type': 'Organization',
			name: 'Is it safe to swim?',
			url: 'https://isitsafetoswim.com/',
			logo: 'https://isitsafetoswim.com/icon-512.png',
			description:
				'An independent service giving plain-English water-quality verdicts for every designated UK bathing water. Not affiliated with any regulator or water company.',
			areaServed: 'United Kingdom'
		}
	];
</script>

<svelte:head>
	<title>Is it safe to swim? Live UK water quality verdicts</title>
	<meta
		name="description"
		content="Plain-English Yes, Caution or No for over 700 designated UK bathing waters. Live sewage alerts, latest E. coli readings and the official daily pollution-risk forecast."
	/>
	<meta property="og:title" content="Is it safe to swim?" />
	<meta property="og:description" content="A plain-English verdict on UK water quality." />
	<meta property="og:type" content="website" />
	<meta property="og:image" content="https://isitsafetoswim.com/og.png" />
	<meta property="og:image:width" content="1200" />
	<meta property="og:image:height" content="630" />
	<meta property="og:url" content="https://isitsafetoswim.com/" />
	<meta name="twitter:card" content="summary_large_image" />
	<link rel="canonical" href="https://isitsafetoswim.com/" />
	{@html `<script type="application/ld+json">${safeJsonLd(structuredData)}</script>`}
</svelte:head>

<section class="hero">
	<div class="container">
		<p class="kicker">A plain-English verdict on UK water quality</p>
		<h1>
			<span class="serif-large">Is it safe to swim<span class="punct">?</span></span>
		</h1>

		<div class="finder">
			<SearchBox locations={data.searchIndex} />
			<div class="finder-or">
				<span class="rule" aria-hidden="true"></span>
				<span>or</span>
				<span class="rule" aria-hidden="true"></span>
			</div>
			<NearMeButton />
		</div>

		<p class="lede">
			A live answer for every designated bathing water in the UK, combining official
			classifications, the latest samples and real-time sewage discharge data.
		</p>

		<ul class="quick-links">
			<li>
				<a href="/map" data-sveltekit-preload-data="hover">Map of safe beaches today →</a>
			</li>
			<li><a href="/spills" data-sveltekit-preload-data="hover">Sewage spills now →</a></li>
			<li><a href="/beaches">Browse by area →</a></li>
		</ul>

		<p class="coverage">
			{data.meta.count} designated bathing waters across <a href="/beaches/england">England</a>,
			<a href="/beaches/wales">Wales</a>, <a href="/beaches/scotland">Scotland</a> and
			<a href="/beaches/northern-ireland">Northern Ireland</a>.
		</p>
	</div>
</section>

{#if yours.length > 0}
	<section class="block container" aria-labelledby="yours">
		<div class="block-head">
			<h2 id="yours">Your beaches</h2>
			<p class="muted">
				{#if showingYourVerdicts}
					Today's verdict for the bathing waters you saved in this browser.
				{:else}
					The bathing waters you saved in this browser. Open one for today's verdict.
				{/if}
			</p>
		</div>
		<div class="card-grid">
			{#each yours as loc (loc.id)}
				<LocationCard location={loc} />
			{/each}
		</div>
	</section>
{/if}

<section class="block container">
	<div class="block-head">
		<h2>Popular places to check</h2>
		<p class="muted">
			{#if showingVerdicts}
				Today's verdict for the big names people search for most.
			{:else}
				The big names people search for most, with their annual classification. Open one for
				today's verdict.
			{/if}
		</p>
	</div>
	<div class="card-grid">
		{#each data.featured as loc (loc.id)}
			<LocationCard location={loc} />
		{/each}
	</div>
</section>

<section class="block container">
	<p class="block-kicker">Method</p>
	<h2 class="block-h">What we check and how</h2>
	<ol class="methodology">
		<li>
			<span class="numeral" aria-hidden="true">i</span>
			<div class="body">
				<h3>The official classification</h3>
				<p>
					Every year the environment regulators rate each bathing water as Excellent, Good,
					Sufficient or Poor based on four years of bacteria readings. We use that as the
					baseline.
				</p>
			</div>
		</li>
		<li>
			<span class="numeral" aria-hidden="true">ii</span>
			<div class="body">
				<h3>Today's pollution risk</h3>
				<p>
					During the bathing season the Environment Agency and Natural Resources Wales publish a
					daily forecast that flags raised risk after heavy rain, tidal events and other
					expected short-term pollution.
				</p>
			</div>
		</li>
		<li>
			<span class="numeral" aria-hidden="true">iii</span>
			<div class="body">
				<h3>Sewage in the last 48 hours</h3>
				<p>
					We query each water company's live storm overflow feed for discharges within ten
					kilometres of the bathing water. An ongoing or recent event downgrades the verdict.
				</p>
			</div>
		</li>
		<li>
			<span class="numeral" aria-hidden="true">iv</span>
			<div class="body">
				<h3>Rainfall</h3>
				<p>
					Heavy rain in the last 24 hours flushes pollutants into rivers and the sea. We pull
					rainfall from the nearest Environment Agency flood-monitoring station and factor it
					in.
				</p>
			</div>
		</li>
	</ol>
</section>

<style>
	.hero {
		padding: var(--space-8) 0 var(--space-7);
		border-bottom: var(--rule-weight) solid var(--rule);
	}

	.kicker {
		font-family: var(--font-sans);
		font-size: var(--text-sm);
		text-transform: uppercase;
		letter-spacing: 0.14em;
		color: var(--ink-soft);
		margin: 0 0 var(--space-3);
	}

	h1 {
		margin: 0 0 var(--space-5);
	}

	.serif-large {
		font-family: var(--font-serif);
		font-size: clamp(var(--text-3xl), 8vw, var(--text-4xl));
		line-height: 1.02;
		letter-spacing: -0.025em;
		display: block;
	}

	.punct {
		color: var(--yes);
	}

	.lede {
		font-size: var(--text-lg);
		line-height: 1.45;
		max-width: 56ch;
		color: var(--ink-soft);
		margin: var(--space-6) 0 0;
	}

	.finder {
		max-width: 520px;
	}

	.finder-or {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		font-size: var(--text-sm);
		color: var(--ink-soft);
		margin-block: var(--space-4);
		text-transform: uppercase;
		letter-spacing: 0.16em;
	}

	.finder-or .rule {
		flex: 1;
		height: 1px;
		background: var(--rule);
	}

	/* One wrapping row rather than three stacked lines, so the cards start
	   higher on a phone. */
	.quick-links {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2) var(--space-5);
		margin: var(--space-5) 0 0;
		padding: 0;
		list-style: none;
		font-size: var(--text-sm);
	}

	.quick-links a {
		display: inline-block;
		padding-block: var(--space-2);
		text-decoration: none;
	}

	.coverage {
		margin: var(--space-4) 0 0;
		font-size: var(--text-sm);
		color: var(--ink-soft);
		max-width: 48ch;
	}

	.block {
		padding: var(--space-7) var(--space-5);
	}

	.block-head {
		margin-bottom: var(--space-5);
	}

	.block-head h2 {
		margin-bottom: var(--space-2);
	}

	.card-grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
		gap: var(--space-4);
	}

	.block-kicker {
		font-family: var(--font-sans);
		font-size: var(--text-xs);
		text-transform: uppercase;
		letter-spacing: 0.14em;
		color: var(--ink-soft);
		margin: 0 0 var(--space-2);
	}

	.block-h {
		margin-bottom: var(--space-6);
	}

	.methodology {
		list-style: none;
		padding: 0;
		margin: 0;
		display: grid;
		gap: var(--space-7);
		counter-reset: none;
	}

	.methodology li {
		display: grid;
		grid-template-columns: 88px minmax(0, 1fr);
		gap: var(--space-5);
		align-items: baseline;
	}

	.numeral {
		font-family: var(--font-serif);
		font-style: italic;
		font-size: clamp(40px, 6vw, 64px);
		line-height: 1;
		color: var(--ink-muted);
		text-align: right;
		letter-spacing: -0.02em;
	}

	.methodology .body {
		max-width: 56ch;
	}

	.methodology .body h3 {
		font-size: var(--text-lg);
		margin-bottom: var(--space-2);
	}

	.methodology .body p {
		font-size: var(--text-md);
		color: var(--ink-soft);
		margin: 0;
	}

	@media (max-width: 560px) {
		.methodology li {
			grid-template-columns: 56px minmax(0, 1fr);
			gap: var(--space-3);
		}
	}
</style>
