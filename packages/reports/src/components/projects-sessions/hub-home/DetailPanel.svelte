<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import EmptyState from '../../explorer-ui/explorer-kit/EmptyState.svelte';
	import HarnessIcon from '../../explorer-ui/HarnessIcon.svelte';
	import {
		createPanelFocusController,
		handlePanelEscape,
		resolveDetailPanelState
	} from './DetailPanel';
	import type { DetailPanelProps } from './DetailPanel.types';
	import './DetailPanel.css';

	let props: DetailPanelProps = $props();
	const titleId = $props.id();
	let panelElement = $state<HTMLElement>();
	const focus = createPanelFocusController();
	const open = $derived(props.open ?? true);
	const view = $derived(
		resolveDetailPanelState({
			title: props.title,
			hasContent: Boolean(props.children),
			unavailable: props.unavailable,
			emptyMessage: props.emptyMessage,
			showBack: props.showBack,
			hasBackHandler: Boolean(props.onBack),
			hasCloseHandler: Boolean(props.onClose)
		})
	);

	function triggerAction(action?: () => void) {
		action?.();
		focus.release(props.returnFocusTo);
	}

	function onKeydown(event: KeyboardEvent) {
		if (!open || event.defaultPrevented) return;
		const dialog = event.target instanceof Element ? event.target.closest('dialog') : null;
		if (dialog && panelElement && dialog !== panelElement.closest('dialog')) return;
		if (handlePanelEscape(event, props.onClose, props.onBack)) focus.release(props.returnFocusTo);
	}

	$effect(() => {
		focus.sync(open, panelElement, props.returnFocusTo);
	});

	$effect(() => () => {
		focus.cleanup(props.returnFocusTo);
	});
</script>
<svelte:window onkeydown={onKeydown} />

{#if open}
	<hx-aside
		bind:this={panelElement}
		class={`hx-detail-panel ${props.className ?? ''}`.trim()}
		tabindex="-1"
		aria-labelledby={titleId}
		data-part="DetailPanel"
		data-harness-component="detail-panel"
		data-panel-kind={props.kind}
		data-from={props.from}
	>
		<hx-header class="hx-detail-panel-head">
			{#if view.showBackButton}
				<hx-button
					type="button"
					class="hx-detail-panel-icon"
					aria-label={props.backLabel ?? 'Back'}
					onclick={() => triggerAction(props.onBack)}
				>
					<HarnessIcon name="arrow-left" size={20} />
				</hx-button>
			{/if}
			<hx-div class="hx-detail-panel-titles">
				<hx-h2 id={titleId} class="hx-detail-panel-title">{view.heading}</hx-h2>
				{#if props.subtitle}<hx-p class="hx-detail-panel-subtitle">{props.subtitle}</hx-p>{/if}
			</hx-div>
			{#if props.actions}
				<hx-div class="hx-detail-panel-actions">{@render props.actions()}</hx-div>
			{/if}
			{#if view.showCloseButton}
				<hx-button
					type="button"
					class="hx-detail-panel-icon"
					aria-label={props.closeLabel ?? 'Close'}
					onclick={() => triggerAction(props.onClose)}
				>
					<HarnessIcon name="close" size={20} />
				</hx-button>
			{/if}
		</hx-header>

		<hx-div class="hx-detail-panel-body">
			{#if view.unavailableMessage}
				<EmptyState className="hx-detail-panel-empty" role="status" component="detail-panel-empty">
					{view.unavailableMessage}
				</EmptyState>
			{:else if props.children}
				{@render props.children()}
			{/if}
		</hx-div>

		{#if props.footer}
			<hx-footer class="hx-detail-panel-foot">{@render props.footer()}</hx-footer>
		{/if}
	</hx-aside>
{/if}

<style>
	.hx-detail-panel {
		box-sizing: border-box;
		display: grid;
		grid-template-rows: auto minmax(0, 1fr) auto;
		width: min(36rem, 100%);
		max-width: 100vw;
		height: 100dvh;
		margin-inline-start: auto;
		border-inline-start: var(--hx-border-thin) solid var(--hx-color-border);
		background: var(--hx-color-surface);
		color: var(--hx-color-text);
	}
	.hx-detail-panel,
	.hx-detail-panel-head,
	.hx-detail-panel-titles,
	.hx-detail-panel-title,
	.hx-detail-panel-subtitle,
	.hx-detail-panel-body {
		min-width: 0;
	}
	.hx-detail-panel:focus-visible,
	.hx-detail-panel-icon:focus-visible {
		outline: none;
		box-shadow: var(--hx-shadow-halo);
	}
	.hx-detail-panel-head,
	.hx-detail-panel-actions {
		display: flex;
		align-items: center;
		gap: var(--hx-space-8);
	}
	.hx-detail-panel-head,
	.hx-detail-panel-foot {
		padding: var(--hx-space-12) var(--hx-space-16);
	}
	.hx-detail-panel-head {
		border-bottom: var(--hx-border-thin) solid var(--hx-color-border);
	}
	.hx-detail-panel-titles {
		display: flex;
		flex: 1;
		flex-direction: column;
		gap: var(--hx-space-2);
	}
	.hx-detail-panel-title,
	.hx-detail-panel-subtitle {
		margin: 0;
		overflow-wrap: anywhere;
	}
	.hx-detail-panel-title {
		font-size: var(--hx-type-size-xl);
		line-height: var(--hx-style-leading-tight);
		font-weight: var(--hx-style-weight-semibold);
		letter-spacing: var(--hx-style-tracking-tight);
	}
	.hx-detail-panel-subtitle {
		font-size: var(--hx-type-size-sm);
		line-height: var(--hx-style-leading-snug);
		color: var(--hx-color-text-muted);
	}
	.hx-detail-panel-actions {
		flex: none;
		flex-wrap: wrap;
	}
	.hx-detail-panel-icon {
		display: grid;
		flex: none;
		place-items: center;
		min-width: var(--hx-space-44);
		min-height: var(--hx-space-44);
		padding: 0;
		border: var(--hx-border-thin) solid var(--hx-color-border-strong);
		border-radius: var(--hx-radius-control);
		background: transparent;
		color: var(--hx-color-text);
		cursor: pointer;
	}
	.hx-detail-panel-icon:hover {
		background: var(--hx-color-hover);
	}
	.hx-detail-panel-body {
		min-height: 0;
		overflow-y: auto;
		padding: var(--hx-space-16) var(--hx-space-24) var(--hx-space-24);
		overflow-wrap: anywhere;
	}
	.hx-detail-panel-foot {
		border-top: var(--hx-border-thin) solid var(--hx-color-border);
	}
	@media (max-width: 900px) {
		.hx-detail-panel {
			width: min(30rem, 100%);
		}
	}
	@media (max-width: 560px) {
		.hx-detail-panel {
			position: fixed;
			inset: 0;
			z-index: var(--hx-layer-fullscreen);
			width: 100%;
			border-inline-start: 0;
		}
		.hx-detail-panel-head {
			padding: var(--hx-space-10) var(--hx-space-12);
		}
		.hx-detail-panel-body {
			padding: var(--hx-space-16);
		}
	}
</style>
