<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script module lang="ts">
	import type { SecureBrowserStatus } from './SecureBrowser.types';
	export type { SecureBrowserStatus };

	const STATUS_LABELS: Record<SecureBrowserStatus | 'unavailable', string> = {
		active: 'In your control',
		handoff: 'Waiting for you',
		agent: 'Agent paused',
		paused: 'Paused',
		'computer-off': 'Computer off',
		expired: 'Expired',
		stopped: 'Stopped',
		unavailable: 'Unavailable'
	};

	function safeHttpsSite(raw: unknown): { origin: string; display: string } | null {
		if (typeof raw !== 'string') return null;
		const trimmed = raw.trim();
		if (!trimmed || /\s/.test(trimmed) || !URL.canParse(trimmed)) return null;
		const parsed = new URL(trimmed);
		if (parsed.protocol !== 'https:' || parsed.username || parsed.password) return null;
		const path = parsed.pathname && parsed.pathname !== '/' ? parsed.pathname : '';
		return { origin: parsed.origin, display: `${parsed.origin}${path}` };
	}

	function parseTimeLeft(value: number | string | undefined): { label: string; expired: boolean } {
		if (typeof value === 'number') {
			if (!Number.isFinite(value)) return { label: 'Unavailable', expired: false };
			if (value <= 0) return { label: 'Expired', expired: true };
			const whole = Math.ceil(value);
			return whole < 60
				? { label: `${whole}s left`, expired: false }
				: { label: `${Math.floor(whole / 60)}m ${whole % 60}s left`, expired: false };
		}
		if (typeof value === 'string' && value.trim()) {
			const trimmed = value.trim();
			return { label: trimmed, expired: trimmed.toLowerCase() === 'expired' };
		}
		return { label: 'Unavailable', expired: false };
	}
</script>

<script lang="ts">
	import DetailList from '../../shared-primitives/DetailList.svelte';
	import EmptyMessage from './EmptyMessage.svelte';
	import StatusLabel from './StatusLabel.svelte';

	let {
		site = '',
		timeLeft,
		status = 'active',
		computerLabel = '',
		taskTitle = '',
		busy = false,
		disabled = false,
		error = '',
		onHandBack,
		onStop
	}: {
		site?: string;
		timeLeft?: number | string;
		status?: SecureBrowserStatus | string;
		computerLabel?: string;
		taskTitle?: string;
		busy?: boolean;
		disabled?: boolean;
		error?: string;
		onHandBack?: () => void;
		onStop?: () => void;
	} = $props();

	const target = $derived(safeHttpsSite(site));
	const timing = $derived(parseTimeLeft(timeLeft));
	const effectiveStatus = $derived<SecureBrowserStatus | 'unavailable'>(
		status === 'computer-off' || status === 'stopped'
			? status
			: timing.expired
				? 'expired'
				: typeof status === 'string' && Object.hasOwn(STATUS_LABELS, status)
					? (status as SecureBrowserStatus)
					: 'unavailable'
	);
	const pillState = $derived(
		effectiveStatus === 'active' || effectiveStatus === 'agent'
			? 'running'
			: effectiveStatus === 'handoff' || effectiveStatus === 'paused'
				? 'waiting'
				: effectiveStatus === 'unavailable'
					? 'unavailable'
					: 'error'
	);
	const canHandBack = $derived(
		Boolean(onHandBack) &&
			!busy &&
			!disabled &&
			effectiveStatus !== 'computer-off' &&
			effectiveStatus !== 'expired' &&
			effectiveStatus !== 'stopped' &&
			effectiveStatus !== 'unavailable'
	);
	const canStop = $derived(
		Boolean(onStop) &&
			!busy &&
			!disabled &&
			effectiveStatus !== 'stopped' &&
			effectiveStatus !== 'computer-off' &&
			effectiveStatus !== 'unavailable'
	);
	const rows = $derived.by(() => {
		if (!target) return [];
		const list: Array<{ key: string; label: string; value: string; mono?: boolean }> = [
			{ key: 'site', label: 'Site', value: target.origin },
			{ key: 'time', label: 'Time left', value: timing.label, mono: true }
		];
		if (computerLabel.trim())
			list.push({ key: 'computer', label: 'Computer', value: computerLabel.trim() });
		if (taskTitle.trim()) list.push({ key: 'task', label: 'Task', value: taskTitle.trim() });
		return list;
	});
</script>

<hx-section
	class="sb-card"
	data-part="SecureBrowser"
	data-harness-component="secure-browser"
	aria-label="Secure browser"
>
	{#if !target}
		<EmptyMessage text="Secure browser unavailable." />
	{:else}
		<hx-header class="sb-head">
			<hx-div class="sb-title">
				<hx-h3>Take over a sign-in</hx-h3>
				<hx-p class="sb-site">{target.display}</hx-p>
			</hx-div>
			<StatusLabel state={pillState} label={STATUS_LABELS[effectiveStatus]} />
		</hx-header>
		<DetailList
			{rows}
			rowKey={(row) => row.key}
			className="sb-grid"
			valueClass={(row) => (row.mono ? 'sb-num' : '')}
		>
			{#snippet label(row)}{row.label}{/snippet}
			{#snippet children(row)}{row.value}{/snippet}
		</DetailList>
		{#if effectiveStatus === 'computer-off'}
			<hx-p class="sb-notice" role="status">The browser computer is off. Nothing was changed.</hx-p>
		{:else if effectiveStatus === 'expired'}
			<hx-p class="sb-notice" role="status"
				>This sign-in window expired. Start a new request to continue.</hx-p
			>
		{:else if effectiveStatus === 'stopped'}
			<hx-p class="sb-notice" role="status">Session stopped. The agent has no access.</hx-p>
		{:else if effectiveStatus === 'unavailable'}
			<hx-p class="sb-notice" role="status">Browser session status unavailable.</hx-p>
		{:else}
			<hx-p class="sb-boundary"
				>The agent cannot watch this browser step. Hand it back when you are finished.</hx-p
			>
		{/if}
		{#if error}<hx-p class="sb-error" role="alert">{error}</hx-p>{/if}
		<hx-footer class="sb-actions">
			<hx-button
				type="button"
				class="sb-btn sb-primary"
				disabled={!canHandBack}
				onclick={() => onHandBack?.()}>Hand back</hx-button
			>
			<hx-button type="button" class="sb-btn sb-stop" disabled={!canStop} onclick={() => onStop?.()}
				>Stop</hx-button
			>
		</hx-footer>
	{/if}
</hx-section>

<style>
	.sb-card {
		display: grid;
		gap: var(--hx-space-14);
		min-width: 0;
		padding: var(--hx-space-16);
		border-radius: var(--hx-radius-xlarge);
		border: var(--hx-border-thin) solid var(--hx-color-border);
		background: var(--hx-color-surface);
		color: var(--hx-color-text);
		box-sizing: border-box;
	}
	.sb-head {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: var(--hx-space-12);
		flex-wrap: wrap;
	}
	.sb-title {
		display: grid;
		gap: var(--hx-space-4);
		min-width: 0;
		flex: 1 1 180px;
	}
	h3 {
		margin: 0;
		font-size: var(--hx-type-size-base);
		font-weight: var(--hx-style-weight-semibold);
		line-height: var(--hx-style-leading-compact);
	}
	.sb-site,
	.sb-boundary {
		margin: 0;
		font-size: var(--hx-type-size-compact);
		color: var(--hx-color-text-muted);
		overflow-wrap: anywhere;
	}
	.sb-card :global(.sb-grid) {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
		gap: var(--hx-space-10) var(--hx-space-16);
		padding-top: var(--hx-space-12);
		border-top: var(--hx-border-thin) solid var(--hx-color-border);
	}
	.sb-card :global(.sb-grid .detail-row) {
		gap: var(--hx-space-2);
	}
	.sb-card :global(.sb-grid .detail-row:first-child) {
		grid-column: 1 / -1;
	}
	.sb-card :global(.sb-grid dt) {
		font-size: var(--hx-type-size-xs);
		color: var(--hx-color-text-muted);
	}
	.sb-card :global(.sb-grid dd) {
		font-size: var(--hx-type-size-sm);
		font-weight: var(--hx-style-weight-semibold);
		overflow-wrap: anywhere;
	}
	.sb-card :global(.sb-num) {
		font-variant-numeric: var(--hx-style-numeric-tabular);
	}
	.sb-notice {
		margin: 0;
		padding: var(--hx-space-10) var(--hx-space-12);
		border-radius: var(--hx-radius);
		background: var(--hx-color-background);
		border: var(--hx-border-thin) solid var(--hx-color-border);
		font-size: var(--hx-type-size-sm);
		font-weight: var(--hx-style-weight-medium);
		overflow-wrap: anywhere;
	}
	.sb-error {
		margin: 0;
		font-size: var(--hx-type-size-compact);
		font-weight: var(--hx-style-weight-semibold);
		color: var(--hx-color-error-ink);
	}
	.sb-actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--hx-space-10);
		padding-top: var(--hx-space-12);
		border-top: var(--hx-border-thin) solid var(--hx-color-border);
	}
	.sb-btn {
		flex: 1 1 140px;
		min-height: 44px;
		padding: 0 var(--hx-space-16);
		border-radius: var(--hx-radius-pill);
		font: inherit;
		font-size: var(--hx-type-size-sm);
		font-weight: var(--hx-style-weight-semibold);
		cursor: pointer;
	}
	.sb-btn:disabled {
		opacity: var(--hx-opacity-half);
		cursor: not-allowed;
	}
	.sb-primary {
		background: var(--hx-color-primary);
		color: var(--hx-color-primary-contrast);
		border: var(--hx-border-thin) solid transparent;
	}
	.sb-stop {
		background: transparent;
		color: var(--hx-color-error-ink);
		border: var(--hx-border-thin) solid var(--hx-color-error-line);
	}
	.sb-card :focus-visible {
		outline: var(--hx-border-thick) solid var(--hx-color-primary);
		outline-offset: var(--hx-space-2);
	}
</style>
