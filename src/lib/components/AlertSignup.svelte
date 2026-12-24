<script lang="ts">
	let { id, name }: { id: string; name: string } = $props();
</script>

<!-- A plain POST to /alerts, so it works without JavaScript and the page it
     sits on stays cacheable. -->
<p class="intro">
	We will email you if today's verdict for {name} turns to No, and again when it clears. Your
	address is used for nothing else and every email has a link to stop them.
</p>
<form method="post" action="/alerts">
	<input type="hidden" name="b" value={id} />
	<label for="alert-email">Email address</label>
	<div class="row">
		<input
			id="alert-email"
			name="email"
			type="email"
			autocomplete="email"
			inputmode="email"
			required
			maxlength="254"
		/>
		<button type="submit">Email me</button>
	</div>
	<!-- Hidden from people and from assistive technology. Only a bot fills it in. -->
	<div class="trap" aria-hidden="true">
		<label for="alert-website">Leave this empty</label>
		<input id="alert-website" name="website" type="text" tabindex="-1" autocomplete="off" />
	</div>
</form>

<style>
	.intro {
		margin: 0 0 var(--space-4);
	}

	label {
		display: block;
		font-family: var(--font-sans);
		font-size: var(--text-sm);
		font-weight: 500;
		margin-bottom: var(--space-2);
	}

	.row {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-3);
	}

	input[type='email'] {
		flex: 1 1 16rem;
		min-height: 48px;
		padding: var(--space-2) var(--space-3);
		border: var(--rule-weight) solid var(--rule-strong);
		border-radius: var(--radius);
		background: var(--surface);
		color: var(--ink);
		font-size: var(--text-md);
	}

	button {
		min-height: 48px;
		padding: var(--space-3) var(--space-5);
		background: var(--ink);
		color: var(--background);
		font-weight: 500;
		font-size: var(--text-md);
		border-radius: var(--radius);
	}

	button:hover {
		background: var(--link);
	}

	.trap {
		position: absolute;
		left: -10000px;
		width: 1px;
		height: 1px;
		overflow: hidden;
	}
</style>
