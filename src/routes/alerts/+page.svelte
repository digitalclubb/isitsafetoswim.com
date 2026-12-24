<script lang="ts">
	import type { ActionData } from './$types';

	let { form }: { form: ActionData } = $props();

	const ERRORS = {
		location: 'That bathing water was not recognised.',
		email: 'That does not look like an email address. Check it and try again.',
		busy: 'Too many sign-ups from your connection just now. Wait a minute and try again.'
	} as const;
</script>

<svelte:head>
	<title>Email alerts · Is it safe to swim?</title>
</svelte:head>

{#if form && 'sent' in form}
	<h1>Check your inbox</h1>
	<p>
		A confirmation email is on its way, unless that address is already signed up for {form.name}
		or we sent it one in the last hour. Alerts start once you press the link inside it, and it
		expires in 48 hours. If nothing arrives, check your spam folder or try again in an hour.
	</p>
	<p><a href={`/swim/${form.slug}`}>Back to {form.name}</a></p>
{:else if form && 'error' in form}
	<h1>That did not work</h1>
	<p>{ERRORS[form.error]}</p>
	{#if 'slug' in form && form.slug}
		<p><a href={`/swim/${form.slug}`}>Back to {form.name}</a></p>
	{/if}
{:else}
	<h1>Email alerts</h1>
	<p>
		Every bathing water page has a form to ask for an email when today's verdict turns to No, and
		again when it clears. <a href="/">Find a bathing water</a>.
	</p>
{/if}
