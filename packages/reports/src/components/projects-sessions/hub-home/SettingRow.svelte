<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	let {
		name,
		help,
		value,
		options = [],
		status,
		disabled = false,
		changed
	}: {
		name: string;
		help: string;
		value: boolean | string | null;
		options?: { value: string; label: string }[];
		status?: string;
		disabled?: boolean;
		changed?: (value: string | boolean) => void;
	} = $props();
</script>

<hx-div class="setting">
	<hx-div class="copy"><hx-strong>{name}</hx-strong><hx-p>{help}</hx-p></hx-div>
	{#if value === null}
		<hx-span class="status">{status ?? 'Unavailable'}</hx-span>
	{:else if typeof value === 'boolean'}
		<hx-button
			type="button"
			class="switch"
			role="switch"
			aria-label={name}
			aria-checked={value}
			disabled={disabled || !changed}
			onclick={() => changed?.(!value)}
			><hx-span class="track" aria-hidden="true"></hx-span></hx-button
		>
	{:else if options.length > 0}
		<hx-div class="choices" role="group" aria-label={name}>
			{#each options as option (option.value)}
				<hx-button
					type="button"
					aria-pressed={option.value === value}
					disabled={disabled || !changed}
					onclick={() => changed?.(option.value)}>{option.label}</hx-button
				>
			{/each}
		</hx-div>
	{:else}
		<hx-span class="status">{value || status || 'Unavailable'}</hx-span>
	{/if}
</hx-div>

<style>
	.setting {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: var(--hx-space-12);
		flex-wrap: wrap;
		padding-block: var(--hx-space-12);
	}
	.copy {
		flex: 1 1 160px;
		min-width: 0;
		overflow-wrap: anywhere;
	}
	:global(.setting) + .setting {
		border-top: var(--hx-border-thin) solid var(--hx-color-border);
	}
	p {
		margin: var(--hx-space-4) 0 0;
		color: var(--hx-color-text-muted);
		font-size: var(--hx-type-size-sm);
	}
	.status {
		color: var(--hx-color-text-muted);
		font-size: var(--hx-type-size-sm);
		font-weight: var(--hx-style-weight-medium);
	}
	button {
		font: inherit;
		background: none;
		border: 0;
		cursor: pointer;
		color: var(--hx-color-text-supporting);
		min-height: var(--hx-space-44);
		padding: 0 var(--hx-space-16);
		border-radius: var(--hx-radius-small);
		font-weight: var(--hx-style-weight-semibold);
	}
	button:disabled {
		opacity: var(--hx-opacity-disabled);
		cursor: not-allowed;
	}
	button:focus-visible {
		outline: var(--hx-border-thick) solid var(--hx-color-primary);
		outline-offset: var(--hx-space-2);
	}
	.choices {
		display: inline-flex;
		flex-wrap: wrap;
		gap: var(--hx-space-2);
		max-width: 100%;
		padding: var(--hx-space-3);
		border: var(--hx-border-thin) solid var(--hx-color-border-strong);
		border-radius: var(--hx-radius-large);
		background: var(--hx-color-surface-raised);
	}
	[aria-pressed='true'] {
		background: var(--hx-color-selected);
		color: var(--hx-color-text);
		box-shadow: inset 0 0 0 var(--hx-border-thin) var(--hx-color-border-strong);
	}
	.switch {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		min-width: var(--hx-space-48);
		padding: 0;
	}
	.track {
		display: block;
		box-sizing: border-box;
		background: var(--hx-color-border-strong);
		border-radius: var(--hx-radius-pill);
		width: var(--hx-space-48);
		padding: var(--hx-space-3);
	}
	.track::before {
		content: '';
		display: block;
		width: var(--hx-space-20);
		height: var(--hx-space-20);
		background: var(--hx-color-surface);
		border-radius: var(--hx-radius-round);
	}
	[aria-checked='true'] .track {
		background: var(--hx-color-primary);
	}
	[aria-checked='true'] .track::before {
		background: var(--hx-color-primary-contrast);
		margin-left: auto;
	}
</style>
