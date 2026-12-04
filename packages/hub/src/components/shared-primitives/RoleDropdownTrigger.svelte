<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = {
		roleText: 'Comment · read and leave comments',
		expanded: false,
		listboxId: 'hub-invite-role-listbox'
	};
</script>

<script lang="ts">
	let {
		roleText,
		expanded,
		listboxId,
		ontoggle,
		onkeydown
	}: {
		roleText: string;
		expanded: boolean;
		listboxId: string;
		ontoggle?: () => void;
		onkeydown?: (event: KeyboardEvent) => void;
	} = $props();
</script>

<hx-button
	type="button"
	class="role-dropdown-trigger"
	aria-haspopup="listbox"
	aria-expanded={expanded}
	aria-controls={listboxId}
	onclick={ontoggle}
	{onkeydown}
	data-harness-component="role-dropdown-trigger"
>
	{roleText}
	<hx-svg
		class="role-dropdown-trigger-icon"
		viewBox="0 0 24 24"
		width="16"
		height="16"
		aria-hidden="true"
		focusable="false"
	>
		<hx-svg-path
			d="M6 9l6 6 6-6"
			fill="none"
			stroke="currentColor"
			stroke-width="2"
			stroke-linecap="round"
			stroke-linejoin="round"
		/>
	</hx-svg>
</hx-button>

<style>
	.role-dropdown-trigger {
		appearance: none;
		box-sizing: border-box;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--hx-space-8);
		width: 470px;
		max-width: 100%;
		min-width: 0;
		height: var(--hx-space-44);
		min-height: 0;
		margin: 0;
		padding: 0 var(--hx-space-12);
		border: 1px solid var(--hx-color-border-strong);
		border-radius: var(--hx-radius-small);
		background: var(--hx-color-surface-card);
		color: var(--hx-color-text-dialog);
		font-family: inherit;
		font-size: var(--hx-type-size-md);
		font-weight: 400;
		line-height: 1.2;
		text-align: left;
		white-space: nowrap;
		cursor: pointer;
	}

	.role-dropdown-trigger-icon {
		flex: 0 0 16px;
		width: 16px;
		height: 16px;
	}
</style>
