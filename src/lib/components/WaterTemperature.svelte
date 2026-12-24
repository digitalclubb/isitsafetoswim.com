<script lang="ts">
	import type { SeaTemperatureDay } from '#lib/data/types.ts';
	import { seaTemperatureBand, weekChange } from '#lib/live/temperature.ts';

	let { celsius, week = [] }: { celsius: number; week?: SeaTemperatureDay[] } = $props();

	let band = $derived(seaTemperatureBand(celsius));
	let change = $derived(weekChange(week));

	const W = 280;
	const H = 64;
	const PAD = 6;
	// A week of sea temperature rarely moves more than a degree. Scaled to its
	// own range, 0.4°C would fill the chart and read as a plunge, so the scale
	// always spans at least this much.
	const MIN_SPAN_C = 3;

	// Dates are London calendar days. Read at UTC noon and formatted in UTC, so
	// no host timezone can shift one onto its neighbour.
	function dayLabel(date: string): string {
		return new Date(`${date}T12:00:00Z`).toLocaleDateString('en-GB', {
			weekday: 'short',
			day: 'numeric',
			timeZone: 'UTC'
		});
	}

	let chart = $derived.by(() => {
		if (week.length < 2) return null;
		const values = week.map((d) => d.celsius);
		const lo = Math.min(...values);
		const hi = Math.max(...values);
		const mid = (lo + hi) / 2;
		const span = Math.max(hi - lo, MIN_SPAN_C);
		const bottom = mid - span / 2;
		const x = (i: number) => PAD + (i * (W - 2 * PAD)) / (week.length - 1);
		const y = (c: number) => H - PAD - ((c - bottom) / span) * (H - 2 * PAD);
		const points = week.map((d, i) => ({ x: x(i), y: y(d.celsius) }));
		return {
			line: points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' '),
			label: `Daily average sea temperature over the last ${week.length} days, from ${values[0].toFixed(1)}°C on ${dayLabel(week[0].date)} to ${values[values.length - 1].toFixed(1)}°C as today's average.`
		};
	});
</script>

<div class="temp" data-tone={band.tone}>
	<p class="reading">
		<span class="value">{celsius.toFixed(1)}°C</span>
		<span class="band">{band.label}</span>
	</p>
	{#if band.note}
		<p class="note">{band.note}</p>
	{/if}
	{#if chart}
		<figure class="week">
			<figcaption>{change} Daily average over the last {week.length} days.</figcaption>
			<svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={chart.label} preserveAspectRatio="none">
				<polyline points={chart.line} fill="none" vector-effect="non-scaling-stroke" />
			</svg>
			<div class="axis" aria-hidden="true">
				<span>{dayLabel(week[0].date)}</span>
				<span>Today</span>
			</div>
		</figure>
	{/if}
	<p class="source">Sea surface, modelled by Open-Meteo.</p>
</div>

<style>
	.temp {
		padding: var(--space-5);
		background: var(--surface);
		border: var(--rule-weight) solid var(--rule);
		border-left: 4px solid var(--tone-color, var(--ink));
		border-radius: var(--radius-lg);
	}

	.temp[data-tone='yes'] {
		--tone-color: var(--yes);
	}
	.temp[data-tone='caution'] {
		--tone-color: var(--caution);
	}
	.temp[data-tone='no'] {
		--tone-color: var(--no);
	}
	.temp[data-tone='neutral'] {
		--tone-color: var(--ink-muted);
	}

	.reading {
		display: flex;
		align-items: baseline;
		gap: var(--space-3);
		margin: 0;
	}

	.value {
		font-family: var(--font-serif);
		font-size: var(--text-3xl);
		line-height: 1;
		font-feature-settings: 'lnum' 1;
	}

	.band {
		font-family: var(--font-sans);
		font-size: var(--text-sm);
		text-transform: uppercase;
		letter-spacing: 0.1em;
		color: var(--tone-color, var(--ink-soft));
	}

	.note {
		margin: var(--space-3) 0 0;
		font-size: var(--text-md);
		color: var(--ink);
	}

	.week {
		margin: var(--space-4) 0 0;
	}

	figcaption {
		font-size: var(--text-sm);
		color: var(--ink-soft);
		margin-bottom: var(--space-2);
	}

	svg {
		display: block;
		width: 100%;
		max-width: 420px;
		height: 64px;
		border-bottom: var(--rule-weight) solid var(--rule);
	}

	polyline {
		stroke: var(--ink);
		stroke-width: 2;
		stroke-linejoin: round;
		stroke-linecap: round;
	}

	.axis {
		display: flex;
		justify-content: space-between;
		max-width: 420px;
		margin-top: var(--space-2);
		font-size: var(--text-xs);
		color: var(--ink-soft);
	}

	.source {
		margin: var(--space-3) 0 0;
		font-size: var(--text-xs);
		color: var(--ink-soft);
	}
</style>
