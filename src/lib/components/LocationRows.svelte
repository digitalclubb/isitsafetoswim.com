<script lang="ts">
	import { onMount } from 'svelte';
	import { isAdverseRating, ratingLabel } from '#lib/data/rating.ts';
	import type { Classification, Country, CurrentAssessment } from '#lib/data/types.ts';
	import { verdictLabel } from '#lib/map/colours.ts';
	import { loadTodayVerdicts, today } from '#lib/map/today.svelte.ts';

	interface RowLocation {
		id: string;
		slug: string;
		name: string;
		region?: string;
		country: Country;
		classification: Classification;
		currentAssessment?: CurrentAssessment;
	}

	// A hub lists up to 432 beaches that share most of their context, so each
	// row carries only what varies on that page: the area on a classification
	// page, the rating on an area page. Cards repeated "Rated Excellent" on all
	// 432 rows of the Excellent page.
	let {
		locations,
		showRating = false,
		hideRegion
	}: { locations: RowLocation[]; showRating?: boolean; hideRegion?: string } = $props();

	onMount(loadTodayVerdicts);

	function place(loc: RowLocation): string | null {
		const where = loc.region ?? loc.country;
		return where === hideRegion ? null : where;
	}
</script>

<ul class="rows">
	{#each locations as loc (loc.slug)}
		{@const verdict = today.colours[loc.id]}
		{@const rating = ratingLabel(loc.classification, loc.currentAssessment)}
		{@const where = place(loc)}
		<li>
			<a href={`/swim/${loc.slug}`}>
				<span class="name">{loc.name}</span>
				{#if verdict}
					<span class="badge" data-tone={verdict}
						><span class="sr-only">Verdict today: </span>{verdictLabel(verdict)}</span
					>
				{/if}
				{#if where || showRating}
					<span class="meta">
						{#if where}{where}{/if}{#if where && showRating}{' '}<span aria-hidden="true">·</span
							>{' '}{/if}{#if showRating}<span
								class:adverse={isAdverseRating(loc.classification, loc.currentAssessment)}
								aria-label={rating.announced}>{rating.label}</span
							>{/if}
					</span>
				{/if}
			</a>
		</li>
	{/each}
</ul>

<style>
	.rows {
		list-style: none;
		margin: 0;
		padding: 0;
		border-top: var(--rule-weight) solid var(--rule);
	}

	li {
		border-bottom: var(--rule-weight) solid var(--rule);
	}

	a {
		display: grid;
		grid-template-columns: 1fr auto;
		align-items: baseline;
		gap: 2px var(--space-3);
		padding: var(--space-3) 0;
		min-height: 44px;
		color: var(--ink);
		text-decoration: none;
	}

	@media (hover: hover) {
		a:hover .name {
			text-decoration: underline;
			text-underline-offset: 3px;
		}
	}

	.name {
		font-family: var(--font-serif);
		font-size: var(--text-lg);
		line-height: 1.25;
	}

	.meta {
		grid-column: 1 / -1;
		font-size: var(--text-sm);
		color: var(--ink-soft);
	}

	.adverse {
		color: var(--no);
		font-weight: 600;
	}

	.badge {
		font-size: var(--text-xs);
		font-weight: 600;
		text-transform: uppercase;
		letter-spacing: 0.08em;
		padding: 2px var(--space-2);
		border-radius: 999px;
		background: var(--surface-sunken);
		color: var(--ink-soft);
	}

	.badge[data-tone='yes'] {
		background: var(--yes-soft);
		color: var(--yes);
	}

	.badge[data-tone='caution'] {
		background: var(--caution-soft);
		color: var(--caution);
	}

	.badge[data-tone='no'] {
		background: var(--no-soft);
		color: var(--no);
	}

	/* Two columns where there is room, so a long list reads as an index. */
	@media (min-width: 760px) {
		.rows {
			columns: 2;
			column-gap: var(--space-6);
		}

		li {
			break-inside: avoid;
		}
	}
</style>
