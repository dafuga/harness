<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	let {
		kind = 'empty',
		text,
		retry
	}: {
		kind?: 'empty' | 'loading' | 'error' | 'failed' | 'offline';
		text: string;
		retry?: () => void;
	} = $props();
</script>

<hx-div
	data-part="EmptyMessage"
	data-harness-component="empty-message"
	data-kind={kind}
	role={kind === 'error' || kind === 'failed' ? 'alert' : 'status'}
>
	{text}
	{#if retry}<hx-button type="button" onclick={retry}>Try again</hx-button>{/if}
</hx-div>

<style>
	div {
		padding: 16px;
		color: inherit;
		text-align: center;
		overflow-wrap: anywhere;
	}
	div[data-kind='error'],
	div[data-kind='failed'] {
		color: var(--hx-color-error);
	}
	div[data-kind='loading'],
	div[data-kind='offline'] {
		color: var(--hx-color-text-muted);
	}
	button {
		font: inherit;
		background: transparent;
		color: inherit;
		text-decoration: underline;
		min-height: 44px;
		border: 0;
		cursor: pointer;
	}
</style>
