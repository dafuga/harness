<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script module lang="ts">
	import { VaultFactory } from '../../../lib/projects-sessions/hub-home/VaultFactory';
	import type { VaultRequestView } from './VaultRequest.types';
	export type { VaultRequestView };

	const TERMINAL = new Set(['approved', 'denied', 'expired', 'revoked', 'unavailable']);
	const KNOWN_STATUS = new Set(['waiting', 'pending', 'approved', 'denied', 'expired', 'revoked']);
	const CODE_RE = /^\d{6}$/;
	const safe = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

	function remainingText(expiresAt: number | undefined, now: number): string {
		if (typeof expiresAt !== 'number' || !Number.isSafeInteger(expiresAt)) return '';
		const s = Math.max(0, Math.ceil((expiresAt - now) / 1000));
		if (s === 0) return 'Expired';
		return s < 60 ? `${s}s left` : `${Math.floor(s / 60)}m ${s % 60}s left`;
	}

	function resolveStatus(raw: string, expiresAt: number | undefined, now: number): string {
		if (
			raw === 'expired' ||
			(typeof expiresAt === 'number' && Number.isSafeInteger(expiresAt) && expiresAt <= now)
		) {
			return 'expired';
		}
		if (!raw) return 'waiting';
		return KNOWN_STATUS.has(raw) ? raw : 'unavailable';
	}
</script>

<script lang="ts">
	import DetailList from '../../shared-primitives/DetailList.svelte';
	import EmptyMessage from './EmptyMessage.svelte';
	import StatusLabel from './StatusLabel.svelte';

	let {
		request = null,
		now = Date.now(),
		busy = false,
		disabled = false,
		verifiedDevice = false,
		error = '',
		onApprove,
		onDeny,
		onDecision,
		onTakeOver,
		onOpenNative
	}: {
		request?: VaultRequestView | null;
		now?: number;
		busy?: boolean;
		disabled?: boolean;
		verifiedDevice?: boolean;
		error?: string;
		onApprove?: (id: string) => void;
		onDeny?: (id: string) => void;
		onDecision?: (intent: NonNullable<ReturnType<typeof VaultFactory>>) => void;
		onTakeOver?: (id: string) => void;
		onOpenNative?: () => void;
	} = $props();

	// Explicitly project only non-secret display fields.
	const view = $derived.by(() => {
		if (!request || typeof request !== 'object') return null;
		const id = safe(request.id);
		const who = safe(request.who);
		const what = safe(request.what);
		if (!id || !who || !what) return null;
		const rawCode = safe(request.code);
		const status = resolveStatus(safe(request.status).toLowerCase(), request.expiresAt, now);
		const statusLabel = status.charAt(0).toUpperCase() + status.slice(1);
		return {
			id,
			who,
			what,
			expiresAt: request.expiresAt,
			duration: safe(request.duration) || remainingText(request.expiresAt, now) || 'Unavailable',
			broker: safe(request.broker),
			accountLabel: safe(request.accountLabel),
			reason: safe(request.reason),
			mode: safe(request.mode) || 'Approval only · No secret shown',
			code: CODE_RE.test(rawCode) ? rawCode : '',
			status,
			statusLabel,
			terminal: TERMINAL.has(status)
		};
	});
	const locked = $derived(busy || disabled || !view || view.terminal);
	const approveIntent = $derived(
		view
			? VaultFactory('approve', { id: view.id, code: view.code, expiresAt: view.expiresAt }, now)
			: null
	);
	const canDecide = $derived(verifiedDevice === true && !locked && approveIntent !== null);
	const canApprove = $derived(canDecide && Boolean(onApprove || onDecision));
	const canDeny = $derived(canDecide && Boolean(onDeny || onDecision));
	const rows = $derived.by(() => {
		if (!view) return [];
		const list: Array<{ key: string; label: string; value: string; mono?: boolean }> = [
			{ key: 'who', label: 'Who asks', value: view.who },
			{ key: 'duration', label: 'Time limit', value: view.duration, mono: true }
		];
		if (view.broker) list.push({ key: 'broker', label: 'Computer', value: view.broker });
		if (view.accountLabel)
			list.push({ key: 'account', label: 'Account', value: view.accountLabel });
		if (view.code) list.push({ key: 'code', label: 'Match code', value: view.code, mono: true });
		return list;
	});

	function decide(action: 'approve' | 'deny') {
		if (!canDecide || !view) return;
		const intent = VaultFactory(
			action,
			{ id: view.id, code: view.code, expiresAt: view.expiresAt },
			now
		);
		if (!intent) return;
		onDecision?.(intent);
		if (action === 'approve') onApprove?.(intent.id);
		else onDeny?.(intent.id);
	}
</script>

<hx-article
	class="vr-card"
	data-part="VaultRequest"
	data-harness-component="vault-request"
	aria-label="Vault request"
>
	{#if !view}
		<EmptyMessage text="Vault request unavailable." />
	{:else}
		<hx-header class="vr-head">
			<hx-div class="vr-title">
				<hx-h3>{view.what}</hx-h3>
				<hx-p class="vr-sub">Requested by {view.who}</hx-p>
			</hx-div>
			<StatusLabel status={view.status} label={view.statusLabel} />
		</hx-header>
		<DetailList
			{rows}
			rowKey={(row) => row.key}
			className="vr-grid"
			valueClass={(row) => (row.key === 'code' ? 'vr-code' : row.mono ? 'vr-num' : '')}
		>
			{#snippet label(row)}{row.label}{/snippet}
			{#snippet children(row)}{row.value}{/snippet}
		</DetailList>
		{#if view.reason}<hx-p class="vr-reason">{view.reason}</hx-p>{/if}
		<hx-p class="vr-boundary">
			{view.mode}. {verifiedDevice
				? 'Secrets stay on your paired phone.'
				: 'Approve or deny in Vault on your paired iPhone.'}
		</hx-p>
		{#if error}<hx-p class="vr-error" role="alert">{error}</hx-p>{/if}
		<hx-footer class="vr-actions">
			<hx-button
				type="button"
				class="vr-btn vr-approve"
				disabled={!canApprove}
				onclick={() => decide('approve')}>Approve</hx-button
			>
			<hx-button
				type="button"
				class="vr-btn vr-deny"
				disabled={!canDeny}
				onclick={() => decide('deny')}>Deny</hx-button
			>
			{#if onOpenNative && !verifiedDevice}
				<hx-button
					type="button"
					class="vr-btn vr-takeover"
					disabled={busy || disabled}
					onclick={() => onOpenNative?.()}>Open Vault on iPhone</hx-button
				>
			{/if}
			{#if onTakeOver}
				<hx-button
					type="button"
					class="vr-btn vr-takeover"
					disabled={locked}
					onclick={() => view && onTakeOver?.(view.id)}>Take over</hx-button
				>
			{/if}
		</hx-footer>
	{/if}
</hx-article>

<style>
	.vr-card {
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
	.vr-head {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: var(--hx-space-12);
		flex-wrap: wrap;
	}
	.vr-title {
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
		overflow-wrap: anywhere;
	}
	.vr-sub,
	.vr-boundary {
		margin: 0;
		font-size: var(--hx-type-size-compact);
		color: var(--hx-color-text-muted);
		overflow-wrap: anywhere;
	}
	.vr-card :global(.vr-grid) {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
		gap: var(--hx-space-10) var(--hx-space-16);
		padding-top: var(--hx-space-12);
		border-top: var(--hx-border-thin) solid var(--hx-color-border);
	}
	.vr-card :global(.vr-grid .detail-row) {
		gap: var(--hx-space-2);
	}
	.vr-card :global(.vr-grid dt) {
		font-size: var(--hx-type-size-xs);
		color: var(--hx-color-text-muted);
	}
	.vr-card :global(.vr-grid dd) {
		font-size: var(--hx-type-size-sm);
		font-weight: var(--hx-style-weight-semibold);
		overflow-wrap: anywhere;
	}
	.vr-card :global(.vr-num),
	.vr-card :global(.vr-code) {
		font-variant-numeric: var(--hx-style-numeric-tabular);
	}
	.vr-card :global(.vr-code) {
		font-family: var(--hx-font-family-code);
		letter-spacing: var(--hx-style-tracking-label);
	}
	.vr-reason {
		margin: 0;
		padding: var(--hx-space-10) var(--hx-space-12);
		border-radius: var(--hx-radius);
		background: var(--hx-color-background);
		border: var(--hx-border-thin) solid var(--hx-color-border);
		font-size: var(--hx-type-size-sm);
		overflow-wrap: anywhere;
	}
	.vr-error {
		margin: 0;
		font-size: var(--hx-type-size-compact);
		font-weight: var(--hx-style-weight-semibold);
		color: var(--hx-color-error-ink);
	}
	.vr-actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--hx-space-10);
		padding-top: var(--hx-space-12);
		border-top: var(--hx-border-thin) solid var(--hx-color-border);
	}
	.vr-btn {
		flex: 1 1 120px;
		min-height: 44px;
		padding: 0 var(--hx-space-16);
		border-radius: var(--hx-radius-pill);
		font: inherit;
		font-size: var(--hx-type-size-sm);
		font-weight: var(--hx-style-weight-semibold);
		cursor: pointer;
	}
	.vr-btn:disabled {
		opacity: var(--hx-opacity-half);
		cursor: not-allowed;
	}
	.vr-approve {
		background: var(--hx-color-primary);
		color: var(--hx-color-primary-contrast);
		border: var(--hx-border-thin) solid transparent;
	}
	.vr-deny {
		background: transparent;
		color: var(--hx-color-error-ink);
		border: var(--hx-border-thin) solid var(--hx-color-error-line);
	}
	.vr-takeover {
		background: transparent;
		color: var(--hx-color-text);
		border: var(--hx-border-thin) solid var(--hx-color-border-strong);
	}
	.vr-card :focus-visible {
		outline: var(--hx-border-thick) solid var(--hx-color-primary);
		outline-offset: var(--hx-space-2);
	}
</style>
