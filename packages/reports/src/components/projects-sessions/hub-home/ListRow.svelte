<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_s3svhkzvmr -->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import StateBox from './StateBox.svelte';
	import HarnessIcon from '../../explorer-ui/HarnessIcon.svelte';
	import ListRowControl from './ListRowControl.svelte';
	import type { ListNotice, ListRowControl as Control } from './listRow.types';
	let {
		title,
		quietLine,
		dotColor,
		buttons = [],
		open,
		openPopup,
		openClass,
		inline = false,
		meta,
		actions,
		control,
		notice,
		lead,
		details,
		expanded = false,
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
		meta?: Snippet;
		/** A mark before the title, such as pass or fail. */
		lead?: Snippet;
		/** What shows under the row once it is opened in place. */
		details?: Snippet;
		expanded?: boolean;
		actions?: Snippet;
		/** A switch, choices or a list on the right. */
		control?: Control;
		notice?: ListNotice;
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
	{#if notice?.error}
		<hx-span class="row-failed-line">Could not load</hx-span>
		<hx-div class="row-failed-box">
			<StateBox {notice} />
		</hx-div>
	{:else if notice?.loading}
		<hx-span class="row-wait" role="status" aria-label="Loading"></hx-span>
	{:else}{@render content()}{/if}
{/snippet}
{#snippet content()}
	{#if lead}{@render lead()}{/if}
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
	{:else if control}
		<ListRowControl name={title} {...control} />
	{:else if buttons.length && title}
		<hx-div class="row actions" data-field="buttons">
			{#each buttons.slice(0, 2) as button, index}
				<hx-button
					type="button"
					class={'btn sm ' + (button.tone ?? '')}
					disabled={button.disabled || !buttonTapped}
					data-action="buttonTapped"
					onclick={(event: MouseEvent) => buttonTapped?.(index, event)}
					>{#if button.tone === 'ok'}<HarnessIcon
							name="check"
							size={14}
						/>{/if}{button.label}</hx-button
				>
			{/each}
		</hx-div>
	{/if}
{/snippet}
{#snippet row()}
	<hx-div
		data-part="ListRow"
		class="li stackp"
		aria-busy={notice?.loading}
		data-harness-component="list-row">{@render body()}</hx-div
	>
{/snippet}
{#if inline}
	<hx-span class="li stackp" data-harness-component="list-row">{@render body()}</hx-span>
{:else if details}
	<hx-div class="list-row-box"
		>{@render row()}{#if expanded}<hx-div class="list-row-details">{@render details()}</hx-div
			>{/if}</hx-div
	>
{:else}{@render row()}{/if}

<style>
	.row-wait {
		display: block;
		min-height: var(--hx-space-16);
	}
	.row-failed-line {
		color: var(--hx-color-text-muted);
		font-size: var(--hx-type-size-compact-plus);
	}
	.row-failed-box {
		display: none;
		width: 72%;
	}
	@media (max-width: 640px) {
		.row-wait {
			min-height: calc(var(--hx-space-44) + var(--hx-space-3));
		}
		.row-failed-line {
			display: none;
		}
		.row-failed-box {
			display: block;
		}
	}
</style>
