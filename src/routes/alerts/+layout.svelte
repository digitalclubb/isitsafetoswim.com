<script lang="ts">
	let { children } = $props();
</script>

<!-- Confirm and unsubscribe links carry the token that controls a reader's
     subscription, so these pages are kept out of search, out of analytics (see
     the root layout) and out of the referrer of every page reached from here,
     including our own, which load the analytics beacon and would report a
     full referrer. strict-origin rather than no-referrer: under no-referrer
     the browser sends "Origin: null" on the confirm and unsubscribe forms, and
     SvelteKit's CSRF check rejects them. -->
<svelte:head>
	<meta name="robots" content="noindex" />
	<meta name="referrer" content="strict-origin" />
</svelte:head>

<article class="page container narrow">
	<p class="kicker">Email alerts</p>
	{@render children()}
</article>

<style>
	.page {
		padding-block: var(--space-7);
	}

	.kicker {
		font-family: var(--font-sans);
		font-size: var(--text-xs);
		text-transform: uppercase;
		letter-spacing: 0.14em;
		color: var(--ink-soft);
		margin: 0 0 var(--space-2);
	}

	.page :global(h1) {
		font-size: var(--text-2xl);
		margin-bottom: var(--space-4);
	}

	.page :global(form) {
		margin-top: var(--space-5);
	}

	.page :global(.action) {
		min-height: 48px;
		padding: var(--space-3) var(--space-5);
		background: var(--ink);
		color: var(--background);
		font-weight: 500;
		font-size: var(--text-md);
		border-radius: var(--radius);
	}

	.page :global(.action:hover) {
		background: var(--link);
	}
</style>
