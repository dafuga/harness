<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_hstelifajg -->
<script module lang="ts">
	export const example = { text: 'spec' };

	export const examples = {
		HubRemindersPage: { text: 'Laptop overloaded', tone: 'warning' },
		HubMembersPage: { text: 'Owner', tone: 'neutral' } as const
	};
</script>

<script lang="ts">
	let { text, tone = 'default' }: { text: string; tone?: 'default' | 'warning' | 'neutral' } =
		$props();
</script>

<hx-span
	class="status-chip"
	class:warning={tone === 'warning'}
	class:neutral={tone === 'neutral'}
	data-harness-component="status-chip"
	>{#if tone === 'warning'}<svg
			class="status-chip-icon"
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			stroke-width="1.6"
			stroke-linecap="round"
			stroke-linejoin="round"
			aria-hidden="true"><rect x="3" y="4" width="18" height="12" rx="1" /><path d="M8 20h8" /></svg
		>{/if}{text}</hx-span
>

<style>
	.status-chip {
		display: inline-flex;
		align-items: center;
		box-sizing: border-box;
		width: auto;
		min-width: 46px;
		height: 22px;
		margin: 0;
		padding: 0 9px;
		border: 0;
		border-radius: 999px;
		background: var(--hx-color-info-soft);
		color: var(--hx-color-info-ink);
		font-size: 12px;
		font-weight: 600;
		line-height: 22px;
		white-space: nowrap;
	}

	.status-chip.warning {
		gap: 8px;
		min-width: 0;
		height: 36px;
		padding: 0 12px;
		border: 1px solid var(--hx-color-border-strong);
		background: var(--hx-color-warning-soft);
		color: var(--hx-color-text);
		font-size: 11px;
		font-weight: 400;
		letter-spacing: normal;
		line-height: 1.4;
	}

	.status-chip-icon {
		flex: 0 0 14px;
		width: 14px;
		height: 14px;
		color: var(--hx-color-text);
	}

	.status-chip.neutral {
		justify-content: center;
		min-width: 112px;
		height: 26px;
		padding: 5px 12px;
		background: var(--hx-color-surface-raised);
		color: var(--hx-color-text-supporting);
		font-size: 13px;
		font-weight: 600;
		letter-spacing: normal;
		line-height: normal;
	}
</style>
