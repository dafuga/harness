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
	import EmptyMessage from './EmptyMessage.svelte';
	import StatusLabel from './StatusLabel.svelte';
	import './SecureBrowser.css';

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
			? 'ready'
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
	const isTerminal = $derived(
		effectiveStatus === 'computer-off' ||
			effectiveStatus === 'expired' ||
			effectiveStatus === 'stopped' ||
			effectiveStatus === 'unavailable'
	);
	const noticeText = $derived(
		effectiveStatus === 'computer-off'
			? 'The browser computer is off. Nothing was changed.'
			: effectiveStatus === 'expired'
				? 'This sign-in window expired. Start a new request to continue.'
				: effectiveStatus === 'stopped'
					? 'Session stopped. The agent has no access.'
					: effectiveStatus === 'unavailable'
						? 'Browser session status unavailable.'
						: ''
	);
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
			<hx-h3>{isTerminal ? 'Take over a sign-in' : 'You are in control'}</hx-h3>
			<StatusLabel state={pillState} label={STATUS_LABELS[effectiveStatus]} />
		</hx-header>
		<hx-div class="sb-frame">
			<hx-div class="sb-chrome">
				<hx-div class="sb-chrome-site">
					<hx-svg
						class="sb-lock"
						viewBox="0 0 24 24"
						width="15"
						height="15"
						fill="none"
						stroke="currentColor"
						stroke-width="2"
						stroke-linecap="round"
						stroke-linejoin="round"
						aria-hidden="true"
					>
						<hx-svg-rect x="5" y="11" width="14" height="9" rx="2" />
						<hx-svg-path d="M8 11V8a4 4 0 0 1 8 0v3" />
					</hx-svg>
					<hx-p class="sb-site">{target.display}</hx-p>
				</hx-div>
				<hx-span class="sb-time">{timing.label}</hx-span>
			</hx-div>
			<hx-div class="sb-viewport" role={isTerminal ? 'status' : undefined}>
				{#if isTerminal}
					<hx-strong>{STATUS_LABELS[effectiveStatus]}</hx-strong>
					<hx-p>{noticeText}</hx-p>
				{:else}
					<hx-strong>The real page opens here</hx-strong>
					<hx-p>You sign in yourself, in a secure browser profile.</hx-p>
					<hx-div class="sb-ghost-bars" aria-hidden="true">
						<hx-span class="sb-ghost"></hx-span>
						<hx-span class="sb-ghost"></hx-span>
						<hx-span class="sb-ghost sb-ghost-short"></hx-span>
					</hx-div>
				{/if}
			</hx-div>
		</hx-div>
		{#if computerLabel.trim() || taskTitle.trim()}
			<hx-p class="sb-meta">
				{#if computerLabel.trim()}<hx-span>{computerLabel.trim()}</hx-span>{/if}
				{#if taskTitle.trim()}<hx-span>{taskTitle.trim()}</hx-span>{/if}
			</hx-p>
		{/if}
		{#if !isTerminal}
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
			<hx-button
				type="button"
				class="sb-btn sb-stop"
				disabled={!canStop}
				onclick={() => onStop?.()}>Stop</hx-button
			>
		</hx-footer>
	{/if}
</hx-section>
