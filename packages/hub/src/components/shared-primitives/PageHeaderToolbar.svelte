<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_7wuj2yjd6u -->
<script module lang="ts">
	export const example = {
		title: 'Requests',
		get leading() {
			return done;
		},
		get actions() {
			return refresh;
		}
	};
</script>

<script lang="ts">
	import type { Snippet } from 'svelte';

	let {
		title,
		leading,
		actions
	}: {
		title: string;
		leading?: Snippet;
		actions?: Snippet;
	} = $props();
</script>

{#snippet done()}
	<hx-button type="button" class="toolbar-done">Done</hx-button>
{/snippet}

{#snippet refresh()}
	<hx-button type="button" class="toolbar-refresh" aria-label="Refresh requests">
		<hx-svg class="toolbar-icon-desktop" viewBox="0 0 16 16" aria-hidden="true">
			<hx-svg-path d="M13 8a5 5 0 1 1-1.5-3.5M13 2.5v3h-3"></hx-svg-path>
		</hx-svg>
		<hx-svg class="toolbar-icon-phone" viewBox="0 0 24 24" aria-hidden="true">
			<hx-svg-path d="M20 12a8 8 0 1 1-2.34-5.66M20 4v4h-4"></hx-svg-path>
		</hx-svg>
	</hx-button>
{/snippet}

<hx-section class="page-header-toolbar" data-harness-component="page-header" data-variant="toolbar">
	<hx-div class="toolbar-leading">{@render leading?.()}</hx-div>
	<hx-h1 class="toolbar-title">{title}</hx-h1>
	<hx-div class="toolbar-actions">{@render actions?.()}</hx-div>
</hx-section>

<style>
	.page-header-toolbar {
		box-sizing: border-box;
		display: flex;
		align-items: center;
		gap: var(--hx-space-12);
		width: 100%;
		min-height: calc(var(--hx-space-48) + var(--hx-space-8));
		padding: 0 var(--hx-space-24);
		border-bottom: var(--hx-border-thin) solid var(--hx-color-border);
		background: var(--hx-color-background);
		color: var(--hx-color-text);
	}
	.toolbar-title {
		margin: 0;
		font-size: var(--hx-type-size-base);
		font-weight: var(--hx-style-weight-bold);
		line-height: var(--hx-style-leading-snug);
	}
	.toolbar-leading,
	.toolbar-actions {
		display: flex;
	}
	.toolbar-actions {
		margin-inline-start: auto;
	}
	.toolbar-done,
	.toolbar-refresh {
		box-sizing: border-box;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		height: var(--hx-space-32);
		min-width: 0;
		min-height: 0;
		border: var(--hx-border-thin) solid var(--hx-color-border);
		border-radius: var(--hx-radius-small);
		background: var(--hx-color-surface);
		cursor: pointer;
	}
	.toolbar-done {
		padding: 0 var(--hx-space-12);
		color: var(--hx-color-text);
		font: inherit;
		font-size: var(--hx-type-size-compact);
		font-weight: var(--hx-style-weight-semibold);
	}
	.toolbar-refresh {
		width: var(--hx-space-32);
		padding: 0;
		color: var(--hx-color-text-supporting);
	}
	.toolbar-icon-desktop,
	.toolbar-icon-phone {
		display: block;
		width: var(--hx-space-16);
		height: var(--hx-space-16);
		fill: none;
		stroke: currentColor;
		stroke-width: 1.6;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.toolbar-icon-phone {
		display: none;
	}
	@media (max-width: 600px) {
		.page-header-toolbar {
			display: grid;
			grid-template-columns: 1fr auto 1fr;
			min-height: calc(var(--hx-space-48) + var(--hx-space-8) + var(--hx-border-thin));
			padding: 0 var(--hx-space-8);
		}
		.toolbar-title {
			font-size: calc((var(--hx-type-size-base) + var(--hx-type-size-lg)) / 2);
			text-align: center;
		}
		.toolbar-actions {
			justify-self: end;
		}
		.toolbar-done,
		.toolbar-refresh {
			height: var(--hx-space-44);
			min-width: var(--hx-space-44);
			border: 0;
			background: transparent;
		}
		.toolbar-done {
			padding: 0 var(--hx-space-8);
			color: var(--hx-color-primary-ink);
			font-size: var(--hx-type-size-base);
		}
		.toolbar-icon-desktop {
			display: none;
		}
		.toolbar-icon-phone {
			display: block;
			width: var(--hx-space-22);
			height: var(--hx-space-22);
			stroke-width: 2;
		}
	}
</style>
