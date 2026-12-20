<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script module lang="ts">
	import type { VaultRequestView } from './VaultRequest.types';
	export type { VaultRequestView };

	const TERMINAL = new Set(['approved', 'denied', 'expired', 'revoked']);
	const CODE_RE = /^\d{6}$/;
	const safe = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

	function remainingText(expiresAt: number | undefined, now: number): string {
		if (typeof expiresAt !== 'number' || !Number.isSafeInteger(expiresAt)) return '';
		const s = Math.max(0, Math.ceil((expiresAt - now) / 1000));
		if (s === 0) return 'Expired';
		return s < 60 ? `${s}s left` : `${Math.floor(s / 60)}m ${s % 60}s left`;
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
		error = '',
		onApprove,
		onDeny,
		onTakeOver
	}: {
		request?: VaultRequestView | null;
		now?: number;
		busy?: boolean;
		disabled?: boolean;
		error?: string;
		onApprove?: (id: string) => void;
		onDeny?: (id: string) => void;
		onTakeOver?: (id: string) => void;
	} = $props();

	// Explicitly project only non-secret display fields.
	const view = $derived.by(() => {
		if (!request || typeof request !== 'object') return null;
		const id = safe(request.id);
		const who = safe(request.who);
		const what = safe(request.what);
		if (!id || !who || !what) return null;
		const rawCode = safe(request.code);
		const rawStatus = safe(request.status) || 'waiting';
		const expired =
			rawStatus.toLowerCase() === 'expired' ||
			(typeof request.expiresAt === 'number' &&
				Number.isSafeInteger(request.expiresAt) &&
				request.expiresAt <= now);
		const status = expired ? 'expired' : rawStatus;
		const statusLabel = status.charAt(0).toUpperCase() + status.slice(1);
		return {
			id,
			who,
			what,
			duration: safe(request.duration) || remainingText(request.expiresAt, now) || 'Unavailable',
			broker: safe(request.broker),
			accountLabel: safe(request.accountLabel),
			reason: safe(request.reason),
			mode: safe(request.mode) || 'Approval only · No secret shown',
			code: CODE_RE.test(rawCode) ? rawCode : '',
			status,
			statusLabel,
			terminal: expired || TERMINAL.has(status.toLowerCase())
		};
	});
	const locked = $derived(busy || disabled || !view || view.terminal);
	const rows = $derived.by(() => {
		if (!view) return [];
		const list: Array<{ key: string; label: string; value: string; mono?: boolean }> = [
			{ key: 'who', label: 'Who asks', value: view.who },
			{ key: 'duration', label: 'Time limit', value: view.duration, mono: true }
		];
		if (view.broker) list.push({ key: 'broker', label: 'Computer', value: view.broker });
		if (view.accountLabel) list.push({ key: 'account', label: 'Account', value: view.accountLabel });
		if (view.code) list.push({ key: 'code', label: 'Match code', value: view.code, mono: true });
		return list;
	});
</script>

<hx-article class="vr-card" data-part="VaultRequest" data-harness-component="vault-request" aria-label="Vault request">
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
		<hx-p class="vr-boundary">{view.mode}. Secrets stay on your paired phone.</hx-p>
		{#if error}<hx-p class="vr-error" role="alert">{error}</hx-p>{/if}
		<hx-footer class="vr-actions">
			<hx-button
				type="button"
				class="vr-btn vr-approve"
				disabled={locked || !onApprove}
				onclick={() => view && onApprove?.(view.id)}>Approve</hx-button
			>
			<hx-button
				type="button"
				class="vr-btn vr-deny"
				disabled={locked || !onDeny}
				onclick={() => view && onDeny?.(view.id)}>Deny</hx-button
			>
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
	.vr-card { display: grid; gap: 14px; min-width: 0; padding: 16px; border-radius: 16px; border: 1px solid var(--hx-color-border, var(--oh-line, #31312e)); background: var(--hx-color-surface, var(--oh-card, #212121)); color: var(--hx-color-text, #f5f4f1); box-sizing: border-box; }
	.vr-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
	.vr-title { display: grid; gap: 4px; min-width: 0; flex: 1 1 180px; }
	h3 { margin: 0; font-size: 16px; font-weight: 650; line-height: 1.3; overflow-wrap: anywhere; }
	.vr-sub, .vr-boundary { margin: 0; font-size: 13px; color: var(--hx-color-text-muted, var(--oh-muted, #a3a19a)); overflow-wrap: anywhere; }
	.vr-card :global(.vr-grid) { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 10px 16px; padding-top: 12px; border-top: 1px solid var(--hx-color-border, var(--oh-line, #31312e)); }
	.vr-card :global(.vr-grid .detail-row) { gap: 2px; }
	.vr-card :global(.vr-grid dt) { font-size: 12px; color: var(--hx-color-text-muted, var(--oh-muted, #a3a19a)); }
	.vr-card :global(.vr-grid dd) { font-size: 14px; font-weight: 600; overflow-wrap: anywhere; }
	.vr-card :global(.vr-num), .vr-card :global(.vr-code) { font-variant-numeric: tabular-nums; }
	.vr-card :global(.vr-code) { font-family: ui-monospace, Menlo, Consolas, monospace; letter-spacing: 0.08em; }
	.vr-reason { margin: 0; padding: 10px 12px; border-radius: 10px; background: var(--hx-color-background, #181817); border: 1px solid var(--hx-color-border, var(--oh-line, #31312e)); font-size: 13.5px; overflow-wrap: anywhere; }
	.vr-error { margin: 0; font-size: 13px; font-weight: 600; color: var(--hx-color-error-ink, var(--err, #ff7a80)); }
	.vr-actions { display: flex; flex-wrap: wrap; gap: 10px; padding-top: 12px; border-top: 1px solid var(--hx-color-border, var(--oh-line, #31312e)); }
	.vr-btn { flex: 1 1 120px; min-height: 44px; padding: 0 16px; border-radius: 22px; font: inherit; font-size: 14px; font-weight: 650; cursor: pointer; }
	.vr-btn:disabled { opacity: 0.5; cursor: not-allowed; }
	.vr-approve { background: var(--hx-color-primary, var(--oh-warn, #f3c33b)); color: var(--hx-color-primary-contrast, #0d1a26); border: 1px solid transparent; }
	.vr-deny { background: transparent; color: var(--hx-color-error-ink, #ff7a80); border: 1px solid var(--hx-color-error-line, color-mix(in srgb, #ff7a80 45%, transparent)); }
	.vr-takeover { background: transparent; color: var(--hx-color-text, #f5f4f1); border: 1px solid var(--hx-color-border-strong, var(--oh-muted, #555)); }
	.vr-card :focus-visible { outline: 2px solid var(--hx-color-primary, #f3c33b); outline-offset: 2px; }
</style>
