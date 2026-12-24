<script lang="ts">
	import type { DischargeEvent } from '#lib/data/types.ts';
	import { londonFullDate } from '#lib/util/time.ts';
	import { isUnconfirmedOngoing } from '#lib/verdict/engine.ts';

	// `now` is the clock the verdict was decided on, so a card near the
	// seven-day mark cannot disagree with the verdict above it.
	let { discharges, now }: { discharges: DischargeEvent[]; now: Date } = $props();

	function formatTime(iso: string): string {
		const t = Date.parse(iso);
		if (!Number.isFinite(t)) return '';
		const diff = Date.now() - t;
		const mins = Math.round(diff / 60000);
		if (mins < 60) return mins <= 1 ? 'a minute ago' : `${mins} minutes ago`;
		const hours = Math.round(mins / 60);
		if (hours < 24) return hours === 1 ? 'an hour ago' : `${hours} hours ago`;
		const days = Math.round(hours / 24);
		return days === 1 ? 'yesterday' : `${days} days ago`;
	}

	// What is running now leads, nearest first, because that is what the
	// verdict rests on. Finished spills follow by how recently they ended, and
	// a report the water company has not updated in a week goes last.
	function rank(d: DischargeEvent): number {
		if (!d.ongoing) return 1;
		return isUnconfirmedOngoing(d, now) ? 2 : 0;
	}

	let sorted = $derived(
		[...discharges].sort((a, b) => {
			const byRank = rank(a) - rank(b);
			if (byRank !== 0) return byRank;
			if (rank(a) === 1) {
				const at = (d: DischargeEvent) => Date.parse(d.endedAt ?? d.startedAt) || 0;
				return at(b) - at(a);
			}
			return a.distanceMetres - b.distanceMetres;
		})
	);

	// Some feeds name the overflow ("Baglan Sea Storm Overflow"), others give a
	// bare code ("SWS00007") that needs the word to make sense.
	function outfallLabel(name: string): string {
		return /overflow/i.test(name) ? name : `Overflow ${name}`;
	}

	function formatDistance(metres: number): string {
		if (metres < 1000) return `${Math.round(metres / 100) * 100}m`;
		const km = metres / 1000;
		return km < 10 ? `${km.toFixed(1)}km` : `${Math.round(km)}km`;
	}
</script>

<ul class="list">
	{#each sorted as event, i (event.outfallName + i)}
		{@const stuck = isUnconfirmedOngoing(event, now)}
		<li class:ongoing={event.ongoing && !stuck}>
			<div class="when">
				<span class="dot" aria-hidden="true"></span>
				<span>
					{#if stuck}
						<strong>Reported ongoing</strong> since {londonFullDate(event.startedAt)}, not updated by
						the water company
					{:else if event.ongoing}
						<strong>Ongoing</strong>, started {formatTime(event.startedAt)}
					{:else if event.endedAt}
						Ended {formatTime(event.endedAt)}
					{:else}
						Started {formatTime(event.startedAt)}
					{/if}
				</span>
			</div>
			<div class="what">
				{formatDistance(event.distanceMetres)} away{#if event.receivingWater}, into {event.receivingWater}{/if}
			</div>
			<div class="outfall muted">
				{outfallLabel(event.outfallName)}
			</div>
		</li>
	{/each}
</ul>

<style>
	.list {
		list-style: none;
		padding: 0;
		margin: 0;
		display: grid;
		gap: var(--space-3);
	}

	li {
		display: grid;
		gap: 2px;
		padding: var(--space-4);
		border: var(--rule-weight) solid var(--rule);
		border-radius: var(--radius);
		background: var(--surface);
	}

	li.ongoing {
		border-color: var(--no);
		background: var(--no-soft);
	}

	/* Two flex items only, the dot and one span, so the gap sits after the
	   dot and never opens up inside the sentence. */
	.when {
		display: flex;
		gap: var(--space-2);
		align-items: baseline;
		font-size: var(--text-sm);
	}

	.dot {
		width: 8px;
		height: 8px;
		border-radius: 50%;
		background: var(--caution);
		display: inline-block;
		flex: none;
		transform: translateY(-1px);
	}

	li.ongoing .dot {
		background: var(--no);
		animation: pulse 1.6s ease-in-out infinite;
	}

	.what {
		font-family: var(--font-serif);
		font-size: var(--text-lg);
	}

	.outfall {
		font-size: var(--text-sm);
		overflow-wrap: anywhere;
	}

	@keyframes pulse {
		0%, 100% { opacity: 1; }
		50% { opacity: 0.45; }
	}
</style>
