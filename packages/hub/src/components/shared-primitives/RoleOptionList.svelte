<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = {
		rows: [
			{ text: 'Write · read, comment and ask AI', selected: false },
			{ text: 'Comment · read and leave comments', selected: true },
			{ text: 'Read · browse only', selected: false }
		]
	};
</script>

<script lang="ts">
	import RoleOptionRow from './RoleOptionRow.svelte';

	let {
		rows,
		onselect,
		listboxId,
		labelledBy,
		hidden = false,
		onkeydown
	}: {
		rows: { value?: string; text: string; selected: boolean }[];
		onselect?: (value: string) => void;
		listboxId?: string;
		labelledBy?: string;
		hidden?: boolean;
		onkeydown?: (event: KeyboardEvent) => void;
	} = $props();

	/** The stable role ID when given, otherwise the display text. Display copy is never the persisted value. */
	const optionValue = (row: { value?: string; text: string }) => row.value ?? row.text;
</script>

{#snippet optionContent(row: { text: string; selected: boolean })}
	{#if row.selected}
		<RoleOptionRow text={row.text} showIcon={true} />
	{:else}
		<hx-div class="role-option-list-plain">
			<hx-span class="role-option-list-text">{row.text}</hx-span>
		</hx-div>
	{/if}
{/snippet}

<hx-ul
	class="role-option-list"
	role="listbox"
	id={listboxId}
	aria-labelledby={labelledBy}
	{hidden}
	data-harness-component="role-option-list"
>
	{#each rows as row (optionValue(row))}
		{#if onselect}
			<hx-li class="role-option-list-item" role="none">
				<hx-button
					type="button"
					role="option"
					aria-selected={row.selected}
					class="role-option-list-action"
					onclick={() => onselect?.(optionValue(row))}
					{onkeydown}
				>
					{@render optionContent(row)}
				</hx-button>
			</hx-li>
		{:else}
			<hx-li class="role-option-list-item" role="option" aria-selected={row.selected}>
				{@render optionContent(row)}
			</hx-li>
		{/if}
	{/each}
</hx-ul>

<style>
	.role-option-list {
		box-sizing: border-box;
		display: flex;
		flex-direction: column;
		gap: 2px;
		width: 470px;
		height: 134px;
		margin: 0;
		padding: 4px;
		list-style: none;
		border: 1px solid var(--hx-color-surface-card-line);
		border-radius: 8px;
		background: var(--hx-color-surface-card);
	}

	/* A collapsed interactive list stays mounted for aria-controls but is not rendered. */
	.role-option-list[hidden] {
		display: none;
	}

	.role-option-list-item {
		display: block;
		width: 460px;
		height: 40px;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.role-option-list-plain {
		box-sizing: border-box;
		display: flex;
		align-items: center;
		width: 460px;
		height: 40px;
		margin: 0;
		padding: 0 10px;
		border: 0;
		background: transparent;
		color: var(--hx-color-text-dialog);
	}

	/* Interactive rows only (onselect supplied): a native button that fills the option, styled to stay transparent. */
	.role-option-list-action {
		appearance: none;
		display: block;
		box-sizing: border-box;
		width: 100%;
		height: 100%;
		margin: 0;
		padding: 0;
		border: 0;
		background: transparent;
		color: inherit;
		font: inherit;
		text-align: left;
		cursor: pointer;
	}

	.role-option-list-text {
		display: block;
		min-width: 0;
		font-size: 14px;
		font-weight: 400;
		line-height: 20px;
		white-space: nowrap;
		color: var(--hx-color-text-dialog);
	}
</style>
