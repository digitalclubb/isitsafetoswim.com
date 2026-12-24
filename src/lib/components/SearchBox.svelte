<script lang="ts">
	import { goto } from '$app/navigation';
	import { normalisePostcode } from '#lib/data/postcode.ts';
	import type { SearchLocation } from '#lib/data/search-index.ts';
	import { verdictLabel } from '#lib/map/colours.ts';
	import { loadTodayVerdicts, today } from '#lib/map/today.svelte.ts';

	let {
		locations,
		placeholder = 'Beach, town or postcode'
	}: { locations: readonly SearchLocation[]; placeholder?: string } = $props();

	let query = $state('');
	let focused = $state(false);
	let activeIndex = $state(-1);
	let listbox = $state<HTMLUListElement | null>(null);

	let postcode = $derived(normalisePostcode(query));

	function foldDiacritics(input: string): string {
		return input.normalize('NFKD').replace(/[̀-ͯ]/g, '');
	}

	function isInsideContainer(target: EventTarget | null, container: HTMLElement | null): boolean {
		return Boolean(target instanceof Node && container?.contains(target));
	}

	let containerRef = $state<HTMLDivElement | null>(null);

	let results = $derived.by(() => {
		const q = foldDiacritics(query.trim().toLowerCase());
		if (q.length < 2) return [] as SearchLocation[];
		const scored: Array<{ loc: SearchLocation; score: number }> = [];
		for (const loc of locations) {
			const name = foldDiacritics(loc.name.toLowerCase());
			const region = foldDiacritics((loc.region ?? '').toLowerCase());
			let score = 0;
			if (name === q) score = 100;
			else if (name.startsWith(q)) score = 60;
			else if (name.includes(q)) score = 30;
			else if (region.includes(q)) score = 15;
			if (score > 0) scored.push({ loc, score });
		}
		scored.sort((a, b) => b.score - a.score || a.loc.name.localeCompare(b.loc.name, 'en-GB'));
		return scored.slice(0, 8).map((r) => r.loc);
	});

	// Quiet while a postcode is half typed ("BN2 1"), which matches nothing yet
	// and is not a mistake.
	let noMatch = $derived(
		focused &&
			query.trim().length >= 2 &&
			!postcode &&
			!/^[A-Z]{1,2}\d/i.test(query.trim()) &&
			results.length === 0
	);

	function handleKeydown(e: KeyboardEvent) {
		if (e.key === 'Enter') {
			e.preventDefault();
			const selected = activeIndex >= 0 ? results[activeIndex] : null;
			if (selected) goto(`/swim/${selected.slug}`);
			else if (postcode) goto(`/near/${postcode}`);
			else if (results[0]) goto(`/swim/${results[0].slug}`);
			return;
		}
		if (results.length === 0) return;
		if (e.key === 'ArrowDown') {
			e.preventDefault();
			activeIndex = Math.min(activeIndex + 1, results.length - 1);
		} else if (e.key === 'ArrowUp') {
			e.preventDefault();
			activeIndex = Math.max(activeIndex - 1, 0);
		} else if (e.key === 'Escape') {
			query = '';
			activeIndex = -1;
		}
	}
</script>

<div class="search" bind:this={containerRef}>
	<label class="sr-only" for="bw-search">Search for a UK bathing water</label>
	<input
		id="bw-search"
		type="search"
		autocomplete="off"
		spellcheck="false"
		bind:value={query}
		onkeydown={handleKeydown}
		onfocus={() => {
			focused = true;
			// Today's verdicts for the suggestions, the same snapshot the map and
			// the cards read, fetched only once someone starts to search.
			loadTodayVerdicts();
		}}
		onblur={(e) => {
			if (!isInsideContainer(e.relatedTarget, containerRef)) focused = false;
		}}
		role="combobox"
		aria-controls="bw-search-listbox"
		aria-expanded={focused && results.length > 0}
		aria-autocomplete="list"
		aria-activedescendant={activeIndex >= 0 ? `bw-opt-${activeIndex}` : undefined}
		{placeholder}
	/>
	<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">
		<circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" stroke-width="1.6" />
		<path d="M16 16l4 4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
	</svg>

	{#if focused && results.length > 0}
		<ul
			id="bw-search-listbox"
			role="listbox"
			class="results"
			bind:this={listbox}
		>
			{#each results as loc, i (loc.id)}
				<li role="presentation">
					<a
						id={`bw-opt-${i}`}
						href={`/swim/${loc.slug}`}
						role="option"
						aria-selected={i === activeIndex}
						class:active={i === activeIndex}
						data-sveltekit-preload-data="hover"
						data-sveltekit-preload-code="tap"
					>
						<span class="loc-name">{loc.name}</span>
						{#if today.colours[loc.id]}
							<span class="badge" data-tone={today.colours[loc.id]}
								><span class="sr-only">Verdict today: </span>{verdictLabel(today.colours[loc.id])}</span
							>
						{/if}
						<span class="loc-meta">{loc.region ? `${loc.region} · ` : ''}{loc.country}</span>
					</a>
				</li>
			{/each}
		</ul>
	{/if}

	<!-- Always in the DOM: a live region inserted with its text already in it
	     is usually not announced. -->
	<p class="empty" role="status">
		{#if noMatch}No bathing water or council area matches that. Try a postcode or a county
			such as Cornwall.{/if}
	</p>

	{#if focused && postcode && results.length === 0}
		<a class="postcode-cta" href={`/near/${postcode}`} data-sveltekit-preload-data="hover">
			Find bathing waters near <strong>{postcode}</strong>
		</a>
	{/if}
</div>

<style>
	.search {
		position: relative;
	}

	input {
		width: 100%;
		padding: var(--space-4) var(--space-4) var(--space-4) calc(var(--space-7) + 4px);
		font-size: var(--text-lg);
		font-family: var(--font-sans);
		background: var(--surface);
		color: var(--ink);
		border: var(--rule-weight-strong) solid var(--rule-strong);
		border-radius: var(--radius);
	}

	input::placeholder {
		color: var(--ink-muted);
	}

	.icon {
		position: absolute;
		left: var(--space-4);
		top: 50%;
		transform: translateY(-50%);
		width: 22px;
		height: 22px;
		color: var(--ink-soft);
		pointer-events: none;
	}

	.results {
		position: absolute;
		top: calc(100% + 4px);
		left: 0;
		right: 0;
		background: var(--surface);
		border: var(--rule-weight) solid var(--rule-strong);
		border-radius: var(--radius);
		box-shadow: var(--shadow-card);
		list-style: none;
		padding: 4px;
		margin: 0;
		max-height: 360px;
		overflow: auto;
		z-index: 10;
	}

	.results a {
		width: 100%;
		text-align: left;
		padding: var(--space-3) var(--space-4);
		display: grid;
		grid-template-columns: 1fr auto;
		align-items: baseline;
		gap: 2px var(--space-3);
		border-radius: var(--radius);
		cursor: pointer;
		color: var(--ink);
		text-decoration: none;
		transition: background-color 80ms ease-out;
	}

	.results a:hover,
	.results a.active,
	.results a:focus-visible {
		background: var(--surface-sunken);
	}

	.results a:active {
		background: var(--rule);
	}

	.loc-name {
		font-family: var(--font-serif);
		font-size: var(--text-lg);
	}

	.loc-meta {
		grid-column: 1 / -1;
		font-size: var(--text-sm);
		color: var(--ink-soft);
	}

	/* Same treatment as the verdict badge on location cards. */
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

	.empty {
		position: absolute;
		top: calc(100% + 4px);
		left: 0;
		right: 0;
		margin: 0;
		padding: var(--space-3) var(--space-4);
		background: var(--surface);
		border: var(--rule-weight) solid var(--rule-strong);
		border-radius: var(--radius);
		box-shadow: var(--shadow-card);
		font-size: var(--text-base);
		color: var(--ink-soft);
		z-index: 10;
	}
	.empty:empty {
		display: none;
	}


	.postcode-cta {
		position: absolute;
		top: calc(100% + 4px);
		left: 0;
		right: 0;
		display: block;
		padding: var(--space-3) var(--space-4);
		background: var(--surface);
		border: var(--rule-weight) solid var(--rule-strong);
		border-radius: var(--radius);
		box-shadow: var(--shadow-card);
		font-size: var(--text-md);
		color: var(--ink);
		text-decoration: none;
		z-index: 10;
	}

	.postcode-cta:hover,
	.postcode-cta:focus-visible {
		background: var(--surface-sunken);
	}
</style>
