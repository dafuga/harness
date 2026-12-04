<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = {
		label: 'Role',
		roleText: 'Comment · read and leave comments',
		expanded: true,
		listboxId: 'hub-invite-role-listbox',
		rows: [
			{ text: 'Write · read, comment and ask AI', selected: false },
			{ text: 'Comment · read and leave comments', selected: true },
			{ text: 'Read · browse only', selected: false }
		]
	};
</script>

<script lang="ts">
	import RoleDropdownTrigger from '../shared-primitives/RoleDropdownTrigger.svelte';
	import RoleOptionList from '../shared-primitives/RoleOptionList.svelte';

	let {
		label,
		roleText,
		expanded,
		listboxId,
		rows,
		ontoggle,
		onselect
	}: {
		label: string;
		roleText: string;
		expanded: boolean;
		listboxId: string;
		rows: { text: string; selected: boolean }[];
		ontoggle?: () => void;
		onselect?: (text: string) => void;
	} = $props();

	const labelId = $derived(`${listboxId}-label`);
	/** Interactive use (any callback supplied) hides the list while collapsed; the static fixture keeps it. */
	const showListbox = $derived(expanded || !(ontoggle || onselect));
</script>

<hx-div
	class="hub-invite-role-selector"
	role="group"
	aria-label={label}
	data-harness-component="hub-invite-dialog-role-selector"
>
	<hx-span class="hub-invite-role-selector-label" id={labelId}>{label}</hx-span>
	<hx-div
		class="hub-invite-role-selector-combobox"
		role="combobox"
		aria-labelledby={labelId}
		aria-haspopup="listbox"
		aria-expanded={expanded}
		aria-controls={listboxId}
	>
		<RoleDropdownTrigger {roleText} {expanded} {listboxId} {ontoggle} />
	</hx-div>
	{#if showListbox}
		<hx-div
			class="hub-invite-role-selector-listbox"
			id={listboxId}
			role="listbox"
			aria-labelledby={labelId}
		>
			<RoleOptionList {rows} {onselect} />
		</hx-div>
	{/if}
</hx-div>

<style>
	.hub-invite-role-selector {
		box-sizing: border-box;
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 6px;
		width: 472px;
		max-width: 100%;
		margin: 0;
		padding: 0;
	}

	.hub-invite-role-selector-label {
		display: block;
		font-size: 13px;
		font-weight: 600;
		line-height: 16px;
		white-space: nowrap;
		color: var(--hx-color-text-dialog);
	}

	.hub-invite-role-selector-combobox,
	.hub-invite-role-selector-listbox {
		display: block;
		max-width: 100%;
	}

	/* Phone (up to 600px): follow the phone artboard instead of the desktop layout. */
	@media (max-width: 600px) {
		.hub-invite-role-selector {
			gap: 8px;
			width: 350px;
		}

		.hub-invite-role-selector :global(.role-dropdown-trigger) {
			width: 350px;
			height: 52px;
			padding: 0 15px;
		}

		.hub-invite-role-selector :global(.role-option-list) {
			width: 350px;
			height: auto;
		}

		.hub-invite-role-selector :global(.role-option-list-item),
		.hub-invite-role-selector :global(.role-option-list-plain),
		.hub-invite-role-selector :global(.role-option-row) {
			width: 100%;
			height: 48px;
		}

		.hub-invite-role-selector :global(.role-option-list-plain) {
			padding-left: 38px;
		}

		.hub-invite-role-selector :global(.role-option-row) {
			flex-direction: row-reverse;
			justify-content: flex-end;
			gap: 12px;
			padding-left: 10px;
		}
	}
</style>
