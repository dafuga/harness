<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = {
		sessions: [{ title: '{session title}', href: '#session', origin: '{origin}' }]
	};
</script>

<script lang="ts">
	import SessionRow from './SessionRow.svelte';

	let {
		sessions
	}: {
		sessions: { title: string; href: string; origin: string }[];
	} = $props();
</script>

<hx-ul class="session-list" data-harness-component="session-list">
	{#each sessions as session, index (index)}
		<hx-li class="session-item">
			<SessionRow title={session.title} href={session.href} origin={session.origin} />
		</hx-li>
	{/each}
</hx-ul>

<style>
	.session-list {
		display: grid;
		gap: var(--hx-space-8);
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.session-item {
		margin: 0;
		padding: 0;
		list-style: none;
	}

	/* The design draws each session as a bare line: no row border, radius or extra height. */
	.session-list .session-item :global(.session-row) {
		box-sizing: border-box;
		height: 22px;
		padding: 1px;
		border: 0;
		border-radius: 0;
	}
</style>
