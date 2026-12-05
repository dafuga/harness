<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_6ch4cueznf -->
<script module lang="ts">
	export const example = { title: 'Projects', newProjectLabel: 'New project' };
</script>

<script lang="ts">
	import SectionHeading from '../shared-primitives/SectionHeading.svelte';
	import NewProjectButton from '../shared-primitives/NewProjectButton.svelte';

	let {
		title,
		newProjectLabel,
		onNewProject
	}: {
		title: string;
		newProjectLabel: string;
		onNewProject?: (event: MouseEvent) => void;
	} = $props();
</script>

<hx-section
	class="projects-page-header"
	data-harness-component="hub-tracker-overview-projects-page-header"
>
	<hx-div class="projects-page-header-title">
		<SectionHeading label={title} />
	</hx-div>
	<NewProjectButton label={newProjectLabel} onclick={onNewProject} />
</hx-section>

<style>
	/* Desktop: 72px tall bar with 32px side padding. 72px = 64px + 8px tokens. */
	.projects-page-header {
		box-sizing: border-box;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--hx-space-16);
		height: calc(var(--hx-space-64) + var(--hx-space-8));
		min-width: 0;
		margin: 0;
		padding: 0 var(--hx-space-32);
	}

	.projects-page-header-title {
		display: flex;
		align-items: center;
		min-width: 0;
	}

	/* 22px has no named type token: 1.1 x the xl token (20px) gives 22px. */
	.projects-page-header-title :global(h2) {
		height: var(--hx-space-30);
		line-height: var(--hx-space-30);
		color: var(--hx-color-text);
		font-size: calc(var(--hx-type-size-xl) * 1.1);
		font-weight: var(--hx-style-weight-bold);
	}

	.projects-page-header :global(.new-project-button) {
		flex: none;
	}

	/* Phone (up to 600px): follows Phone.html .top and .new, not the stacked desktop bar. */
	@media (max-width: 600px) {
		.projects-page-header {
			height: auto;
			padding: var(--hx-space-20) var(--hx-space-16);
		}

		/* 26px has no named type token: 1.3 x the xl token (20px) gives 26px. */
		.projects-page-header-title :global(h2) {
			line-height: var(--hx-style-leading-tight);
			font-size: calc(var(--hx-type-size-xl) * 1.3);
		}

		.projects-page-header :global(.new-project-button) {
			height: var(--hx-space-44);
			border: var(--hx-border-thin) solid var(--hx-color-primary-line);
			border-radius: var(--hx-radius-large);
			font-size: var(--hx-type-size-md);
		}
	}
</style>
