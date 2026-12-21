<!-- @harness-tier molecule -->
<!-- @harness-atoms atoms -->
<!-- @harness-uid u_2blqf4jdah -->
<script lang="ts">
	import type { Snippet } from 'svelte';
	let {
		value = $bindable(''),
		label,
		id,
		name,
		required,
		disabled = false,
		compact = false,
		expanded = false,
		display,
		title,
		onchange,
		class: className,
		children
	}: {
		value?: string;
		label: string;
		id?: string;
		name?: string;
		required?: boolean;
		disabled?: boolean;
		compact?: boolean;
		expanded?: boolean;
		display?: string;
		title?: string;
		onchange?: (event: Event & { currentTarget: HTMLSelectElement }) => void;
		class?: string;
		children: Snippet;
	} = $props();
	let field = $state<HTMLSelectElement>();
	let listRows = $state(2);
	$effect(() => {
		const select = field;
		if (!expanded || !select) return;
		const measure = () => {
			listRows = Math.max(
				2,
				Math.min(8, select.options.length + select.querySelectorAll('optgroup').length)
			);
		};
		const observer = new MutationObserver(measure);
		observer.observe(select, { childList: true, subtree: true });
		measure();
		return () => observer.disconnect();
	});
	const shown = $derived(
		display && display.length > 16 ? `${display.slice(0, 6)}…${display.slice(-6)}` : display
	);
</script>

<hx-span
	class="report-select"
	class:disabled
	class:compact
	class:expanded
	class:has-display={display !== undefined && !expanded}
	data-harness-component="select"
>
	<hx-select
		class={className}
		bind:value
		bind:this={field}
		size={expanded ? listRows : undefined}
		aria-label={label}
		{id}
		{name}
		{required}
		{disabled}
		{onchange}
		title={title ?? display}
	>
		{@render children()}
	</hx-select>
	<hx-svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
		<hx-svg-path d="m4 6 4 4 4-4" />
	</hx-svg>
	{#if display !== undefined && !expanded}<hx-span class="report-select-value" aria-hidden="true"
			>{shown}</hx-span
		>{/if}
</hx-span>

<style>
	.report-select {
		position: relative;
		display: inline-block;
		min-width: 0;
		max-width: 100%;
	}
	/* Under its class, so no surface rule for fields or icons outranks these. */
	.report-select select {
		width: 100%;
		min-height: 44px;
		padding-inline-end: var(--hx-space-42);
		appearance: none;
		cursor: pointer;
	}
	.report-select svg {
		position: absolute;
		inset-inline-end: 14px;
		top: 50%;
		width: 16px;
		height: 16px;
		transform: translateY(-50%);
		pointer-events: none;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.5;
		stroke-linecap: round;
		stroke-linejoin: round;
		color: var(--hx-color-text-muted);
	}
	.disabled {
		opacity: var(--hx-opacity-dim);
	}
	select:disabled {
		cursor: not-allowed;
	}

	.compact select {
		min-height: 32px;
		height: 32px;
		padding-block: 0;
		padding-inline-end: var(--hx-space-30);
	}
	.compact svg {
		inset-inline-end: 9px;
		width: 12px;
		height: 12px;
	}
	.has-display select {
		color: transparent;
	}
	.has-display :global(option) {
		color: var(--text, var(--hx-color-text));
		background: var(--hx-color-surface, var(--hx-color-surface));
	}
	.report-select-value {
		position: absolute;
		inset-inline: 12px 32px;
		top: 50%;
		transform: translateY(-50%);
		overflow: hidden;
		white-space: nowrap;
		pointer-events: none;
		font: inherit;
		color: inherit;
	}
	.report-select.expanded select {
		height: auto;
		padding-inline-end: var(--hx-space-14);
	}
	.expanded svg {
		display: none;
	}
	@media (pointer: coarse) {
		.compact select {
			min-height: 44px;
			height: 44px;
		}
	}

	@media (forced-colors: active) {
		.has-display select {
			color: CanvasText;
		}
		.report-select-value {
			display: none;
		}
		.report-select select {
			appearance: auto;
		}
		.report-select svg {
			display: none;
		}
	}
</style>
