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
		if (computerLabel.trim()) list.push({ key: 'computer', label: 'Computer', value: computerLabel.trim() });
		if (taskTitle.trim()) list.push({ key: 'task', label: 'Task', value: taskTitle.trim() });
		return list;
	});
</script>

<hx-section class="sb-card" data-part="SecureBrowser" data-harness-component="secure-browser" aria-label="Secure browser">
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
			<hx-p class="sb-notice" role="status">This sign-in window expired. Start a new request to continue.</hx-p>
		{:else if effectiveStatus === 'stopped'}
			<hx-p class="sb-notice" role="status">Session stopped. The agent has no access.</hx-p>
		{:else if effectiveStatus === 'unavailable'}
			<hx-p class="sb-notice" role="status">Browser session status unavailable.</hx-p>
		{:else}
			<hx-p class="sb-boundary">The agent cannot watch this browser step. Hand it back when you are finished.</hx-p>
		{/if}
		{#if error}<hx-p class="sb-error" role="alert">{error}</hx-p>{/if}
		<hx-footer class="sb-actions">
			<hx-button
				type="button"
				class="sb-btn sb-primary"
				disabled={!canHandBack}
				onclick={() => onHandBack?.()}>Hand back</hx-button
			>
			<hx-button
				type="button"
				class="sb-btn sb-stop"
				disabled={!canStop}
				onclick={() => onStop?.()}>Stop</hx-button
			>
		</hx-footer>
	{/if}
</hx-section>

<style>
	.sb-card { display: grid; gap: 14px; min-width: 0; padding: 16px; border-radius: 16px; border: 1px solid var(--hx-color-border, var(--oh-line, #31312e)); background: var(--hx-color-surface, var(--oh-card, #212121)); color: var(--hx-color-text, #f5f4f1); box-sizing: border-box; }
	.sb-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
	.sb-title { display: grid; gap: 4px; min-width: 0; flex: 1 1 180px; }
	h3 { margin: 0; font-size: 16px; font-weight: 650; line-height: 1.3; }
	.sb-site, .sb-boundary { margin: 0; font-size: 13px; color: var(--hx-color-text-muted, var(--oh-muted, #a3a19a)); overflow-wrap: anywhere; }
	.sb-card :global(.sb-grid) { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 10px 16px; padding-top: 12px; border-top: 1px solid var(--hx-color-border, var(--oh-line, #31312e)); }
	.sb-card :global(.sb-grid .detail-row) { gap: 2px; }
	.sb-card :global(.sb-grid .detail-row:first-child) { grid-column: 1 / -1; }
	.sb-card :global(.sb-grid dt) { font-size: 12px; color: var(--hx-color-text-muted, var(--oh-muted, #a3a19a)); }
	.sb-card :global(.sb-grid dd) { font-size: 14px; font-weight: 600; overflow-wrap: anywhere; }
	.sb-card :global(.sb-num) { font-variant-numeric: tabular-nums; }
	.sb-notice { margin: 0; padding: 10px 12px; border-radius: 10px; background: var(--hx-color-background, #181817); border: 1px solid var(--hx-color-border, var(--oh-line, #31312e)); font-size: 13.5px; font-weight: 500; overflow-wrap: anywhere; }
	.sb-error { margin: 0; font-size: 13px; font-weight: 600; color: var(--hx-color-error-ink, var(--err, #ff7a80)); }
	.sb-actions { display: flex; flex-wrap: wrap; gap: 10px; padding-top: 12px; border-top: 1px solid var(--hx-color-border, var(--oh-line, #31312e)); }
	.sb-btn { flex: 1 1 140px; min-height: 44px; padding: 0 16px; border-radius: 22px; font: inherit; font-size: 14px; font-weight: 650; cursor: pointer; }
	.sb-btn:disabled { opacity: 0.5; cursor: not-allowed; }
	.sb-primary { background: var(--hx-color-primary, var(--oh-warn, #f3c33b)); color: var(--hx-color-primary-contrast, #0d1a26); border: 1px solid transparent; }
	.sb-stop { background: transparent; color: var(--hx-color-error-ink, #ff7a80); border: 1px solid var(--hx-color-error-line, color-mix(in srgb, #ff7a80 45%, transparent)); }
	.sb-card :focus-visible { outline: 2px solid var(--hx-color-primary, #f3c33b); outline-offset: 2px; }
</style>
