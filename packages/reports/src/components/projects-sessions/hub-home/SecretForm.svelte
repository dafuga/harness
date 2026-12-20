<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script module lang="ts">
	import type { SecretKind, SecretRequirement, SecretSavedSummary } from './SecretForm.types';
	export type { SecretKind, SecretRequirement, SecretSavedSummary };

	const KIND_LABELS: Record<SecretKind, string> = {
		password: 'Password',
		card: 'Card number',
		code: 'Verification code',
		key: 'API key'
	};
	const safe = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
	const asKind = (v: unknown): SecretKind | null =>
		v === 'password' || v === 'card' || v === 'code' || v === 'key' ? v : null;

	function safeSiteOrigin(value: unknown): string {
		const raw = safe(value);
		if (!raw || /\s/.test(raw) || !URL.canParse(raw)) return '';
		const parsed = new URL(raw);
		return parsed.protocol === 'https:' && !parsed.username && !parsed.password ? parsed.origin : '';
	}
</script>

<script lang="ts">
	import DetailList from '../../shared-primitives/DetailList.svelte';
	import EmptyMessage from './EmptyMessage.svelte';
	import StatusLabel from './StatusLabel.svelte';

	let {
		requirement = null,
		busy = false,
		disabled = false,
		verifiedDevice = false,
		error = '',
		saved = null,
		onSave,
		onScanCard,
		onOpenNative
	}: {
		requirement?: SecretRequirement | null;
		busy?: boolean;
		disabled?: boolean;
		verifiedDevice?: boolean;
		error?: string;
		saved?: SecretSavedSummary | null;
		onSave?: (submission: { id?: string; kind: SecretKind; label: string; site?: string; value: string }) => void | Promise<void>;
		onScanCard?: () => void;
		onOpenNative?: () => void;
	} = $props();

	let secretValue = $state('');
	let localError = $state('');
	let localSaved = $state<SecretSavedSummary | null>(null);

	const spec = $derived.by(() => {
		if (!requirement || typeof requirement !== 'object') return null;
		const kind = asKind(requirement.kind);
		const label = safe(requirement.label);
		if (!kind || !label) return null;
		return {
			id: safe(requirement.id) || undefined,
			kind,
			kindLabel: KIND_LABELS[kind],
			label,
			site: safeSiteOrigin(requirement.site) || undefined,
			accountHint: safe(requirement.accountHint),
			reason: safe(requirement.reason),
			destination: safe(requirement.destination) || 'Paired Vault'
		};
	});
	const confirmed = $derived.by(() => {
		const candidate = saved ?? localSaved;
		if (!candidate || typeof candidate !== 'object') return null;
		const kind = asKind(candidate.kind);
		const label = safe(candidate.label);
		if (!kind || !label) return null;
		return { kindLabel: KIND_LABELS[kind], label, site: safeSiteOrigin(candidate.site) || undefined };
	});
	const inputId = $derived(`secret-input-${spec?.id ?? spec?.kind ?? 'vault'}`);
	const alertText = $derived(localError || error);
	const canEnterSecret = $derived(verifiedDevice === true && Boolean(onSave));
	const metaRows = $derived.by(() => {
		if (!spec) return [];
		const list: Array<{ key: string; label: string; value: string }> = [];
		if (spec.accountHint) list.push({ key: 'account', label: 'Account', value: spec.accountHint });
		if (spec.reason) list.push({ key: 'reason', label: 'Why it is needed', value: spec.reason });
		return list;
	});

	async function handleSubmit(event: SubmitEvent) {
		event.preventDefault();
		if (!verifiedDevice || !spec || !onSave || busy || disabled) return;
		const value = secretValue;
		// Clear immediately so the secret never lingers in DOM or component state.
		secretValue = '';
		localError = '';
		if (!value.trim()) {
			localError = `Enter the ${spec.kindLabel.toLowerCase()} before saving.`;
			return;
		}
		try {
			await onSave({ id: spec.id, kind: spec.kind, label: spec.label, site: spec.site, value });
			localSaved = { id: spec.id, kind: spec.kind, label: spec.label, site: spec.site };
		} catch {
			localError = 'Could not save to Vault. Nothing was displayed or stored here.';
		}
	}
</script>

<hx-section class="sf-card" data-part="SecretForm" data-harness-component="secret-form" aria-label="Add secret to Vault">
	{#if !spec}
		<EmptyMessage text="Secret form unavailable." />
	{:else if confirmed}
		<hx-header class="sf-head">
			<hx-div class="sf-title">
				<hx-h3>{confirmed.label}</hx-h3>
				<hx-p class="sf-sub">{confirmed.kindLabel} saved{confirmed.site ? ` for ${confirmed.site}` : ''}.</hx-p>
			</hx-div>
			<StatusLabel status="approved" label="Saved" />
		</hx-header>
		<hx-p class="sf-boundary" role="status">Stored straight in {spec.destination}. The value is not shown.</hx-p>
	{:else}
		<hx-header class="sf-head">
			<hx-div class="sf-title">
				<hx-h3>{spec.label}</hx-h3>
				<hx-p class="sf-sub">{spec.kindLabel}{spec.site ? ` · ${spec.site}` : ''}</hx-p>
			</hx-div>
			<StatusLabel status="waiting" label="Vault only" />
		</hx-header>
		{#if metaRows.length > 0}
			<DetailList rows={metaRows} rowKey={(row) => row.key} className="sf-meta">
				{#snippet label(row)}{row.label}{/snippet}
				{#snippet children(row)}{row.value}{/snippet}
			</DetailList>
		{/if}
		{#if !verifiedDevice}
			<hx-p class="sf-boundary" role="status">
				Secrets stay on your paired iPhone. Open Vault there to add this {spec.kindLabel.toLowerCase()}.
			</hx-p>
			{#if alertText}<hx-p class="sf-error" role="alert">{alertText}</hx-p>{/if}
			{#if onOpenNative}
				<hx-footer class="sf-actions">
					<hx-button type="button" class="sf-btn sf-secondary" disabled={busy || disabled} onclick={() => onOpenNative?.()}>Open Vault on iPhone</hx-button>
				</hx-footer>
			{/if}
		{:else}
			<hx-form class="sf-form" onsubmit={handleSubmit}>
				<hx-div class="sf-field">
					<hx-label for={inputId}>{spec.kindLabel}</hx-label>
					<hx-input id={inputId} name="vault-secret" type="password" autocomplete="new-password" spellcheck="false" disabled={busy || disabled || !canEnterSecret} value={secretValue} oninput={(event) => (secretValue = event.currentTarget.value)} placeholder={`Enter ${spec.kindLabel.toLowerCase()}`} />
				</hx-div>
				<hx-p class="sf-boundary">Goes straight into {spec.destination}. Hub never saves or displays the value.</hx-p>
				{#if alertText}<hx-p class="sf-error" role="alert">{alertText}</hx-p>{/if}
				<hx-footer class="sf-actions">
					<hx-button type="submit" class="sf-btn sf-primary" disabled={busy || disabled || !canEnterSecret}>Save to Vault</hx-button>
					{#if spec.kind === 'card' && onScanCard}
						<hx-button type="button" class="sf-btn sf-secondary" disabled={busy || disabled} onclick={onScanCard}>Scan card</hx-button>
					{/if}
				</hx-footer>
			</hx-form>
		{/if}
	{/if}
</hx-section>

<style>
	.sf-card { display: grid; gap: 14px; min-width: 0; padding: 16px; border-radius: 16px; border: 1px solid var(--hx-color-border, var(--oh-line, #31312e)); background: var(--hx-color-surface, var(--oh-card, #212121)); color: var(--hx-color-text, #f5f4f1); box-sizing: border-box; }
	.sf-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
	.sf-title { display: grid; gap: 4px; min-width: 0; flex: 1 1 180px; }
	h3 { margin: 0; font-size: 16px; font-weight: 650; line-height: 1.3; overflow-wrap: anywhere; }
	.sf-sub, .sf-boundary { margin: 0; font-size: 13px; color: var(--hx-color-text-muted, var(--oh-muted, #a3a19a)); overflow-wrap: anywhere; }
	.sf-card :global(.sf-meta) { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 10px 16px; padding-top: 12px; border-top: 1px solid var(--hx-color-border, var(--oh-line, #31312e)); }
	.sf-card :global(.sf-meta .detail-row) { gap: 2px; }
	.sf-card :global(.sf-meta dt) { font-size: 12px; color: var(--hx-color-text-muted, var(--oh-muted, #a3a19a)); }
	.sf-card :global(.sf-meta dd) { font-size: 14px; font-weight: 600; overflow-wrap: anywhere; }
	.sf-form { display: grid; gap: 12px; padding-top: 12px; border-top: 1px solid var(--hx-color-border, var(--oh-line, #31312e)); }
	.sf-field { display: grid; gap: 6px; }
	label { font-size: 13px; font-weight: 600; }
	input { width: 100%; min-height: 44px; padding: 0 12px; box-sizing: border-box; border-radius: 10px; border: 1px solid var(--hx-color-border-strong, var(--oh-muted, #555)); background: var(--hx-color-background, #181817); color: var(--hx-color-text, #f5f4f1); font: inherit; font-size: 15px; }
	.sf-error { margin: 0; font-size: 13px; font-weight: 600; color: var(--hx-color-error-ink, var(--err, #ff7a80)); }
	.sf-actions { display: flex; flex-wrap: wrap; gap: 10px; }
	.sf-btn { flex: 1 1 140px; min-height: 44px; padding: 0 16px; border-radius: 22px; font: inherit; font-size: 14px; font-weight: 650; cursor: pointer; }
	.sf-btn:disabled { opacity: 0.5; cursor: not-allowed; }
	.sf-primary { background: var(--hx-color-primary, var(--oh-warn, #f3c33b)); color: var(--hx-color-primary-contrast, #0d1a26); border: 1px solid transparent; }
	.sf-secondary { background: transparent; color: var(--hx-color-text, #f5f4f1); border: 1px solid var(--hx-color-border-strong, var(--oh-muted, #555)); }
	.sf-card :focus-visible { outline: 2px solid var(--hx-color-primary, #f3c33b); outline-offset: 2px; }
</style>
