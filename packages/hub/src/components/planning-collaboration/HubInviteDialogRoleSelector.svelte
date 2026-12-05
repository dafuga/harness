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
		rows: { value?: string; text: string; selected: boolean }[];
		ontoggle?: () => void;
		onselect?: (value: string) => void;
	} = $props();

	let rootEl: HTMLElement | undefined = $state();
	const labelId = $derived(`${listboxId}-label`);
	/** Interactive use (any callback supplied) keeps the list mounted and hides it while collapsed; the static fixture shows it. */
	const listboxHidden = $derived(Boolean(ontoggle || onselect) && !expanded);

	function focusTrigger() {
		rootEl?.querySelector<HTMLElement>('.role-dropdown-trigger')?.focus();
	}

	/** Selecting an option returns focus to the trigger, because the hidden option cannot keep it. */
	function select(value: string) {
		onselect?.(value);
		focusTrigger();
	}

	/** Escape closes an open popup here, before the surrounding modal sees the key. */
	function closeOnEscape(event: KeyboardEvent) {
		if (event.key !== 'Escape' || !expanded || !ontoggle) return;
		event.preventDefault();
		event.stopPropagation();
		ontoggle();
		focusTrigger();
	}
</script>

<hx-div
	class="hub-invite-role-selector"
	role="group"
	aria-label={label}
	data-harness-component="hub-invite-dialog-role-selector"
	bind:this={rootEl}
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
		<RoleDropdownTrigger {roleText} {expanded} {listboxId} {ontoggle} onkeydown={closeOnEscape} />
	</hx-div>
	<RoleOptionList
		{rows}
		onselect={onselect ? select : undefined}
		{listboxId}
		labelledBy={labelId}
		hidden={listboxHidden}
		onkeydown={closeOnEscape}
	/>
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

	.hub-invite-role-selector-combobox {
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
