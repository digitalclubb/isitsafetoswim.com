<script lang="ts">
	import type { ActionData, PageData } from './$types';

	let { data, form }: { data: PageData; form: ActionData } = $props();
</script>

<svelte:head>
	<title>Confirm email alerts · Is it safe to swim?</title>
</svelte:head>

{#if form?.done}
	<h1>Alerts are on</h1>
	<p>
		We will email you when today's verdict for {form.name} turns to No, and again when it clears.
		Every email has a link to stop them.
	</p>
	<p><a href={`/swim/${form.slug}`}>Back to {form.name}</a></p>
{:else if form || !data.valid}
	<h1>This link has expired</h1>
	<p>
		Confirmation links last 48 hours. Sign up again from the bathing water's page and use the
		newest email.
	</p>
	<p><a href="/">Find a bathing water</a></p>
{:else if data.confirmed}
	<h1>Alerts are already on</h1>
	<p>You are already signed up for {data.name}.</p>
{:else}
	<h1>Confirm alerts for {data.name}</h1>
	<p>Press the button to start getting emails when today's verdict for {data.name} turns to No.</p>
	<form method="post">
		<input type="hidden" name="b" value={data.ref.b} />
		<input type="hidden" name="s" value={data.ref.s} />
		<input type="hidden" name="t" value={data.ref.t} />
		<button class="action" type="submit">Confirm alerts</button>
	</form>
{/if}
