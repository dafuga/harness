<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	let {
		name,
		help,
		value,
		options = [],
		changed
	}: {
		name: string;
		help: string;
		value: boolean | string | null;
		options?: { value: string; label: string }[];
		changed: (value: string | boolean) => void;
	} = $props();
</script>

<hx-div data-part="SettingRow" class="setting">
	<hx-div><hx-strong>{name}</hx-strong><hx-p>{help}</hx-p></hx-div>
	{#if value === null}<hx-span>Unavailable</hx-span>
	{:else if typeof value === 'boolean'}
		<hx-button
			type="button"
			class="switch"
			role="switch"
			aria-label={name}
			aria-checked={value}
			onclick={() => changed(!value)}><hx-span></hx-span></hx-button
		>
	{:else}
		<hx-div role="group" aria-label={name}>
			{#each options as option (option.value)}
				<hx-button
					type="button"
					aria-pressed={option.value === value}
					onclick={() => changed(option.value)}>{option.label}</hx-button
				>
			{/each}
		</hx-div>
	{/if}
</hx-div>

<style>
	.setting {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 12px;
		flex-wrap: wrap;
		padding-block: 12px;
	}
	.setting > div:first-child {
		flex: 1 1 150px;
		min-width: 0;
		overflow-wrap: anywhere;
	}
	:global(.setting) + .setting {
		border-top: 1px solid var(--oh-line);
	}
	p {
		margin: 4px 0 0;
		color: var(--oh-muted);
	}
	button {
		font: inherit;
		background: none;
		border: none;
		cursor: pointer;
		color: inherit;
		min-height: 44px;
		padding: 0 15px;
		border-radius: 24px;
	}
	[role='group'] {
		display: flex;
		border: 1px solid var(--oh-line);
		border-radius: 24px;
	}
	[aria-pressed='true'] {
		background: var(--oh-line);
		font-weight: 600;
	}
	.switch {
		padding: 0;
	}
	.switch span {
		display: block;
		background: var(--oh-muted);
		border-radius: 20px;
		width: 46px;
		padding: 3px;
	}
	.switch span::before {
		content: '';
		display: block;
		width: 22px;
		height: 22px;
		background: #191919;
		border-radius: 50%;
	}
	[aria-checked='true'] span {
		background: #f2bf3f;
	}
	[aria-checked='true'] span::before {
		margin-left: auto;
	}
</style>
