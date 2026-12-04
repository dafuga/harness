<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = {
		heading: 'Running sessions',
		sessions: [{ title: '{session title}', href: '#session', origin: '{origin}' }],
		withoutDetails: '{count} without listed details'
	};
</script>

<script lang="ts">
	import CardFrame from './CardFrame.svelte';
	import SectionHeading from './SectionHeading.svelte';
	import SessionList from './SessionList.svelte';

	let {
		heading,
		sessions,
		withoutDetails
	}: {
		heading: string;
		sessions: { title: string; href: string; origin: string }[];
		withoutDetails: string;
	} = $props();
</script>

<hx-section class="sessions-card" data-harness-component="sessions-card">
	<CardFrame>
		<SectionHeading label={heading} />
		<hx-div class="session-box">
			<SessionList {sessions} />
		</hx-div>
		<hx-p class="session-count">{withoutDetails}</hx-p>
	</CardFrame>
</hx-section>

<style>
	.sessions-card {
		display: block;
		width: 100%;
		margin: 0;
		padding: 0;
	}

	/* The design's card uses the ask surface and option line, not the default card colours. */
	.sessions-card :global(.card-frame) {
		background: var(--hx-color-ask);
		border-color: var(--hx-color-option-line);
	}

	.sessions-card :global([data-harness-component='section-heading'] h2) {
		color: var(--hx-color-text-dialog);
		font-size: 15px;
		font-weight: 700;
	}

	/* SessionList strips the row box; the design draws each session inside a bordered box. */
	.session-box {
		box-sizing: border-box;
		width: 100%;
		min-width: 0;
		padding: 10px 12px;
		border: 1px solid var(--hx-color-surface-card-line);
		border-radius: var(--hx-radius-small);
		background: var(--hx-color-surface-card);
	}

	.session-count {
		margin: 0;
		padding: 0;
		color: var(--hx-color-text-muted);
		font-size: 14px;
		font-weight: 400;
		line-height: 20px;
		white-space: nowrap;
	}
</style>
