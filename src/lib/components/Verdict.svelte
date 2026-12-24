<script lang="ts">
	import type { VerdictResult } from '#lib/data/types.ts';
	import { seaTemperatureBand } from '#lib/live/temperature.ts';
	import { londonClock, londonDate, londonIsoDate, londonIsoDateTime } from '#lib/util/time.ts';

	let {
		verdict,
		locationName,
		country,
		region,
		seaTemperatureC = null
	}: {
		verdict: VerdictResult;
		locationName: string;
		country: string;
		region?: string;
		seaTemperatureC?: number | null;
	} = $props();

	// The verdict is water quality only, so a clean beach in December reads
	// "Yes" beside 8°C water. The temperature is stated as a fact under it, not
	// as advice to stay out, which read as the page hedging its own Yes. The
	// advice itself is in the temperature section it links to.
	let coldBand = $derived.by(() => {
		if (seaTemperatureC == null) return null;
		const band = seaTemperatureBand(seaTemperatureC);
		return band.note ? band : null;
	});

	let tone = $derived(
		verdict.verdict === 'yes' ? 'yes' : verdict.verdict === 'caution' ? 'caution' : 'no'
	);

	// An absolute clock time rather than "just now". The page is cached for
	// five minutes, so a relative phrase is already wrong by the time most
	// visitors read it, and computing one during render made the server and
	// client HTML disagree.
	let formattedTime = $derived(londonClock(verdict.fetchedAt));
	let formattedDate = $derived(londonDate(verdict.fetchedAt));
	let isoDate = $derived(londonIsoDate(verdict.fetchedAt));
	let isoDateTime = $derived(londonIsoDateTime(verdict.fetchedAt));
</script>

<section class="verdict" data-tone={tone} aria-labelledby="verdict-head">
	<header class="head">
		<p class="kicker">
			<span class="dot" aria-hidden="true"></span>
			<span>{country}{region ? ` · ${region}` : ''}</span>
		</p>
		<p class="dateline"><time datetime={isoDate}>{formattedDate}</time></p>
	</header>

	<h1 class="name">{locationName}</h1>

	<p class="headline" id="verdict-head">
		<strong>{verdict.headline}</strong>
		<span class="reason">{verdict.reason}</span>
	</p>

	{#if coldBand && seaTemperatureC != null}
		<p class="sea">
			<a href="#temperature">Sea about {seaTemperatureC.toFixed(1)}°C</a>, {coldBand.label.toLowerCase()}.
		</p>
	{/if}

	<p class="safety">
		<strong>Water quality only.</strong> Not tides, currents, cold water or lifeguard cover. Read the
		local signs before you go in. <a href="/about#cannot-tell-you">What we cannot tell you</a>.
	</p>

	<div class="rule" aria-hidden="true"></div>

	<p class="updated">
		<!-- One flex item, so the row gap separates the phrase from the badge
		     rather than opening up between the label and the time. -->
		<span>Checked <time datetime={isoDateTime}>{formattedTime}</time> UK time</span>
		{#if verdict.dataAge === 'cached'}
			<span class="badge">cached</span>
		{:else if verdict.dataAge === 'unavailable'}
			<span class="badge warn">live data unavailable</span>
		{/if}
	</p>
</section>

<style>
	.verdict {
		padding: var(--space-7) 0 var(--space-6);
		border-top: var(--rule-weight-strong) solid var(--rule-strong);
		border-bottom: var(--rule-weight) solid var(--rule);
		position: relative;
	}

	.verdict::before {
		content: '';
		position: absolute;
		left: 0;
		top: 0;
		width: 64px;
		height: var(--rule-weight-strong);
		background: var(--tone-color, var(--ink));
		transform: translateY(-2px);
	}

	.verdict[data-tone='yes'] {
		--tone-color: var(--yes);
	}
	.verdict[data-tone='caution'] {
		--tone-color: var(--caution);
	}
	.verdict[data-tone='no'] {
		--tone-color: var(--no);
	}

	.head {
		display: flex;
		justify-content: space-between;
		align-items: baseline;
		gap: var(--space-4);
		margin-bottom: var(--space-3);
	}

	.kicker {
		font-family: var(--font-sans);
		font-size: var(--text-xs);
		text-transform: uppercase;
		letter-spacing: 0.12em;
		color: var(--ink-soft);
		margin: 0;
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
	}

	.dateline {
		font-family: var(--font-serif);
		font-style: italic;
		font-size: var(--text-sm);
		color: var(--ink-soft);
		margin: 0;
	}

	.dot {
		width: 8px;
		height: 8px;
		border-radius: 50%;
		background: var(--tone-color);
		display: inline-block;
	}

	.name {
		font-family: var(--font-serif);
		font-size: clamp(var(--text-2xl), 5vw, var(--text-3xl));
		margin: 0 0 var(--space-5);
		line-height: 1.05;
		font-feature-settings: 'kern' 1, 'liga' 1, 'lnum' 1;
	}

	.headline {
		font-family: var(--font-serif);
		margin: 0;
		font-feature-settings: 'kern' 1, 'liga' 1;
	}

	/* The verdict word outranks everything on the page, the beach name
	   included, and the reason sits a tier below it, so a long reason can no
	   longer bury the answer. */
	.headline strong {
		display: block;
		color: var(--tone-color);
		font-weight: 700;
		font-size: clamp(var(--text-3xl), 14vw, 5.5rem);
		line-height: 0.95;
		letter-spacing: -0.03em;
		text-indent: -0.04em;
	}

	.reason {
		display: block;
		margin-top: var(--space-3);
		color: var(--ink);
		font-weight: 400;
		font-size: clamp(var(--text-xl), 4vw, var(--text-2xl));
		line-height: 1.2;
		letter-spacing: -0.01em;
		max-width: 30ch;
		text-wrap: pretty;
	}

	.sea {
		margin: var(--space-5) 0 0;
		font-family: var(--font-sans);
		font-size: var(--text-base);
		font-weight: 600;
		color: var(--ink);
	}

	.sea a {
		color: inherit;
	}

	/* Deliberately not tinted with --tone-color: on a Yes a green note reads
	   as more reassurance, and this line exists to limit what the verdict
	   claims. */
	.safety {
		margin: var(--space-4) 0 0;
		font-family: var(--font-sans);
		font-size: var(--text-sm);
		line-height: 1.5;
		color: var(--ink-soft);
		max-width: 60ch;
	}

	.safety strong {
		color: var(--ink);
	}

	.safety a {
		color: inherit;
	}

	.rule {
		width: 88px;
		height: var(--rule-weight-strong);
		background: var(--tone-color);
		margin: var(--space-5) 0 var(--space-3);
	}

	.updated {
		font-family: var(--font-sans);
		font-size: var(--text-sm);
		color: var(--ink-soft);
		margin: 0;
		display: inline-flex;
		gap: var(--space-3);
		align-items: center;
		text-transform: uppercase;
		letter-spacing: 0.1em;
	}

	.badge {
		display: inline-block;
		font-size: var(--text-xs);
		padding: 2px 8px;
		border-radius: 999px;
		background: var(--surface-sunken);
		color: var(--ink-soft);
		letter-spacing: 0.08em;
	}

	.badge.warn {
		background: var(--caution-soft);
		color: var(--caution);
	}

	@media (max-width: 540px) {
		.head {
			flex-direction: column;
			align-items: flex-start;
			gap: var(--space-2);
		}
	}
</style>
