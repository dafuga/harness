<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_s3svhkzvmr -->
<script lang="ts">
	import type { Snippet } from 'svelte';
	let {
		title,
		quietLine,
		dotColor,
		buttons = [],
		open,
		openPopup,
		openClass,
		inline = false,
		lead,
		meta,
		actions,
		buttonTapped
	}: {
		title: string;
		quietLine?: string;
		dotColor?: 'warn' | 'info' | 'ok';
		buttons?: { label: string; disabled?: boolean; tone?: 'ok' | 'no' }[];
		open?: (event: MouseEvent) => void;
		openPopup?: 'dialog' | 'menu' | 'listbox' | 'tree' | 'grid';
		openClass?: string;
		inline?: boolean;
		lead?: Snippet;
		meta?: Snippet;
		actions?: Snippet;
		buttonTapped?: (index: number, event: MouseEvent) => void;
	} = $props();
</script>

{#snippet caption()}
	<hx-span class="t">
		<hx-strong data-field="title">{title || 'Unavailable'}</hx-strong>
		{#if quietLine}<hx-span class="sub" data-field="quietLine">{quietLine}</hx-span>{/if}
	</hx-span>
{/snippet}
{#snippet body()}
	{@render lead?.()}
	{#if dotColor}<hx-span class={'dot ' + dotColor} data-field="dotColor" aria-hidden="true"
		></hx-span>{/if}
	{#if meta}
		<hx-span class="t">
			{#if open && title}
				<hx-button
					type="button"
					class={openClass ? 't ' + openClass : 't'}
					aria-haspopup={openPopup}
					data-action="open"
					onclick={open}><hx-strong data-field="title">{title}</hx-strong></hx-button
				>
			{:else}<hx-strong data-field="title">{title || 'Unavailable'}</hx-strong>{/if}
			{@render meta()}
		</hx-span>
	{:else if open && title}
		<hx-button
			type="button"
			class={openClass ? 't ' + openClass : 't'}
			aria-haspopup={openPopup}
			data-action="open"
			onclick={open}>{@render caption()}</hx-button
		>
	{:else}{@render caption()}{/if}
	{#if actions}
		{@render actions()}
	{:else if buttons.length && title}
		<hx-div class="row actions" data-field="buttons">
			{#each buttons.slice(0, 2) as button, index}
				<hx-button
					type="button"
					class={'btn sm ' + (button.tone ?? '')}
					disabled={button.disabled || !buttonTapped}
					data-action="buttonTapped"
					onclick={(event: MouseEvent) => buttonTapped?.(index, event)}>{button.label}</hx-button
				>
			{/each}
		</hx-div>
	{/if}
{/snippet}
{#if inline}
	<hx-span class="li stackp" data-harness-component="list-row">{@render body()}</hx-span>
{:else}
	<hx-div data-part="ListRow" class="li stackp" data-harness-component="list-row"
		>{@render body()}</hx-div
	>
{/if}
