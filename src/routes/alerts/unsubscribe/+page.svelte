<script lang="ts">
	import type { ActionData, PageData } from './$types';

	let { data, form }: { data: PageData; form: ActionData } = $props();
</script>

<svelte:head>
	<title>Stop email alerts · Is it safe to swim?</title>
</svelte:head>

{#if form?.done}
	<h1>Alerts stopped</h1>
	<p>
		You will get no more emails{form.name ? ` about ${form.name}` : ''}. Your address has been
		deleted for this bathing water.
	</p>
{:else if !data.valid}
	<h1>No alerts to stop</h1>
	<p>This link does not match an active sign-up. The alerts may already have been stopped.</p>
{:else}
	<h1>Stop alerts for {data.name}?</h1>
	<p>Your address will be deleted for this bathing water.</p>
	<form method="post">
		<input type="hidden" name="b" value={data.ref.b} />
		<input type="hidden" name="s" value={data.ref.s} />
		<input type="hidden" name="t" value={data.ref.t} />
		<button class="action" type="submit">Stop these emails</button>
	</form>
{/if}
