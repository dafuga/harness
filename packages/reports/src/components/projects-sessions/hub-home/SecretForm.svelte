<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script module lang="ts">
	import type { SecretKind, SecretRequirement, SecretSavedSummary } from './SecretForm.types';
	export type { SecretKind, SecretRequirement, SecretSavedSummary };
</script>

<script lang="ts">
	import DetailList from '../../shared-primitives/DetailList.svelte';
	import EmptyMessage from './EmptyMessage.svelte';
	import StatusLabel from './StatusLabel.svelte';
	import { KIND_LABELS, asKind, safe, safeSiteOrigin } from './SecretForm';
	import './SecretForm.css';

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
		onSave?: (submission: {
			id?: string;
			kind: SecretKind;
			label: string;
			site?: string;
			value: string;
		}) => void | Promise<void>;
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
		return {
			kindLabel: KIND_LABELS[kind],
			label,
			site: safeSiteOrigin(candidate.site) || undefined
		};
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

<hx-section
	class="sf-card"
	data-part="SecretForm"
	data-harness-component="secret-form"
	aria-label="Add secret to Vault"
>
	{#if !spec}
		<EmptyMessage text="Secret form unavailable." />
	{:else if confirmed}
		<hx-header class="sf-head">
			<hx-div class="sf-title">
				<hx-h3>{confirmed.label}</hx-h3>
				<hx-p class="sf-sub"
					>{confirmed.kindLabel} saved{confirmed.site ? ` for ${confirmed.site}` : ''}.</hx-p
				>
			</hx-div>
			<StatusLabel status="approved" label="Saved" />
		</hx-header>
		<hx-p class="sf-boundary" role="status"
			>Stored straight in {spec.destination}. The value is not shown.</hx-p
		>
	{:else if !verifiedDevice}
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
		<hx-p class="sf-boundary" role="status">
			Secrets stay on your paired iPhone. Open Vault there to add this {spec.kindLabel.toLowerCase()}.
		</hx-p>
		{#if alertText}<hx-p class="sf-error" role="alert">{alertText}</hx-p>{/if}
		{#if onOpenNative}
			<hx-footer class="sf-actions">
				<hx-button
					type="button"
					class="sf-btn sf-secondary"
					disabled={busy || disabled}
					onclick={() => onOpenNative?.()}>Open Vault on iPhone</hx-button
				>
			</hx-footer>
		{/if}
	{:else}
		<hx-form class="sf-form" onsubmit={handleSubmit}>
			<hx-header class="sf-head">
				<hx-div class="sf-title">
					<hx-h3>{spec.label}</hx-h3>
					<hx-p class="sf-sub">{spec.kindLabel}{spec.site ? ` · ${spec.site}` : ''}</hx-p>
				</hx-div>
				<StatusLabel status="waiting" label="Vault only" />
			</hx-header>
			{#if spec.kind === 'card' && onScanCard}
				<hx-button
					type="button"
					class="sf-scan"
					disabled={busy || disabled}
					onclick={onScanCard}>Scan card</hx-button
				>
			{/if}
			{#if spec.accountHint}
				<hx-div class="sf-field">
					<hx-span class="sf-label">
						{spec.kind === 'card' ? 'Name on card' : 'Account'}
						<hx-span class="sf-auto">filled in for you</hx-span>
					</hx-span>
					<hx-div class="sf-static">{spec.accountHint}</hx-div>
				</hx-div>
			{/if}
			<hx-div class="sf-field">
				<hx-label for={inputId}>{spec.kindLabel}</hx-label>
				<hx-input
					id={inputId}
					name="vault-secret"
					type="password"
					autocomplete="new-password"
					spellcheck="false"
					disabled={busy || disabled || !canEnterSecret}
					value={secretValue}
					oninput={(event) => (secretValue = event.currentTarget.value)}
					placeholder={`Enter ${spec.kindLabel.toLowerCase()}`}
				/>
			</hx-div>
			{#if spec.reason}<hx-p class="sf-boundary">{spec.reason}</hx-p>{/if}
			<hx-p class="sf-boundary"
				>Goes straight into {spec.destination}. Hub never saves or displays the value.</hx-p
			>
			{#if alertText}<hx-p class="sf-error" role="alert">{alertText}</hx-p>{/if}
			<hx-footer class="sf-actions">
				<hx-button
					type="submit"
					class="sf-btn sf-primary"
					disabled={busy || disabled || !canEnterSecret}>Save to Vault</hx-button
				>
			</hx-footer>
		</hx-form>
	{/if}
</hx-section>
