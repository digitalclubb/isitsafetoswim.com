<script lang="ts">
	import { onMount } from 'svelte';
	import { loadSaved, saved, toggleSaved } from '#lib/saved/saved.svelte.ts';

	let { id }: { id: string } = $props();

	onMount(loadSaved);
	let isSaved = $derived(saved.ids.includes(id));
</script>

<!-- Rendered only once storage has been read: before hydration the button
     would do nothing, and where storage is blocked it never could. -->
{#if saved.ready}
	<p class="save">
		<button type="button" aria-pressed={isSaved} onclick={() => toggleSaved(id)}>
			<svg viewBox="0 0 24 24" aria-hidden="true" width="16" height="16">
				<path
					d="M6 3h12v18l-6-4.5L6 21z"
					fill={isSaved ? 'currentColor' : 'none'}
					stroke="currentColor"
					stroke-width="1.6"
					stroke-linejoin="round"
				/>
			</svg>
			<!-- A constant label: aria-pressed carries the state, and a label that
			     changed with it would announce the state twice. -->
			<span>Save to your beaches</span>
		</button>
		<span class="hint">
			{#if isSaved}
				Saved. It is on <a href="/">the homepage</a>. Press again to remove it.
			{:else}
				Kept in this browser only.
			{/if}
		</span>
	</p>
{/if}

<style>
	.save {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2) var(--space-4);
		margin: var(--space-5) 0 0;
	}

	button {
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
		min-height: 44px;
		padding: var(--space-2) var(--space-4);
		background: transparent;
		color: var(--ink);
		border: var(--rule-weight) solid var(--rule-strong);
		border-radius: var(--radius);
		font-family: var(--font-sans);
		font-size: var(--text-sm);
		font-weight: 500;
		transition: background-color 120ms ease;
	}

	button:hover {
		background: var(--surface-sunken);
	}

	.hint {
		font-size: var(--text-sm);
		color: var(--ink-soft);
	}

	.hint a {
		color: inherit;
	}
</style>
