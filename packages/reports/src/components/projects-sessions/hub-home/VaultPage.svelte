<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import EmptyMessage from './EmptyMessage.svelte';
	import ListGroup from './ListGroup.svelte';
	import ListRow from './ListRow.svelte';
	import SecretForm from './SecretForm.svelte';
	import SecureBrowser from './SecureBrowser.svelte';
	import ContainerBrowserView from './ContainerBrowserView.svelte';
	import StatusLabel from './StatusLabel.svelte';
	import VaultPageRequests from './VaultPageRequests.svelte';
	import VaultPageSecondary from './VaultPageSecondary.svelte';
	import VaultRequest from './VaultRequest.svelte';
	import { VaultFactory } from '$reports/lib/projects-sessions/hub-home/VaultFactory';
	import {
		decisionBody,
		pickPairing,
		pickRequest,
		pickSaved,
		pickSavedLogins,
		pickSecret,
		projectRow
	} from './VaultPage';
	import type { VaultPageProps } from './VaultPage.types';
	import '$reports/lib/styles/hub-home/opus-home.css';
	import './VaultPage.css';

	let {
		pending, open, paired, authorized, requests, savedLogins, recentDecisions, pairingRows,
		initialTab = 'pending', loading = false, error = '', now = Date.now(), verifiedDevice = false,
		activeRequest, secretRequirement, secretSaved = null, secureBrowser,
		onRetry, onApprove, onDeny, onDecision, onTakeOver, onSaveSecret,
		onScanCard, onHandBack, onStopBrowser, onToggleLogin, containerBrowser, onTakeOverBrowser,
		onBrowserBack, onBrowserForward, onBrowserReload, onRestartBrowser
	}: VaultPageProps = $props();

	let chosenTab = $state<'pending' | 'history' | null>(null);
	const selectedTab = $derived(chosenTab ?? (initialTab === 'history' ? 'history' : 'pending'));
	const isPaired = $derived(paired !== false);
	const isOwnerAuthorized = $derived(authorized === true && isPaired);
	const isVerifiedNative = $derived(isOwnerAuthorized && verifiedDevice === true);
	const verifiedPending = $derived(
		isPaired &&
			authorized !== false &&
			typeof pending === 'number' &&
			Number.isSafeInteger(pending) &&
			pending >= 0
			? pending
			: undefined
	);
	const canLaunch = $derived(Boolean(open && isPaired && authorized !== false));
	const hasRequestFeed = $derived(Array.isArray(requests));
	const canShowRequests = $derived(isOwnerAuthorized && hasRequestFeed);
	const safeRows = $derived(
		canShowRequests && requests
			? requests.filter((item) => item && typeof item === 'object').map(projectRow)
			: []
	);
	const safeDecisions = $derived(
		isOwnerAuthorized && Array.isArray(recentDecisions)
			? recentDecisions.filter((item) => item && typeof item === 'object').map(projectRow)
			: []
	);
	const safeLogins = $derived(isOwnerAuthorized ? pickSavedLogins(savedLogins) : []);
	const safePairing = $derived(isOwnerAuthorized ? pickPairing(pairingRows, now) : []);
	const pendingRows = $derived(safeRows.filter((row) => row.status === 'Pending on iPhone'));
	const historyRows = $derived(safeRows.filter((row) => row.status !== 'Pending on iPhone'));
	const visibleRows = $derived(selectedTab === 'pending' ? pendingRows : historyRows);
	const safeRequest = $derived(isOwnerAuthorized ? pickRequest(activeRequest) : null);
	// The page owns the decision: VaultFactory builds the intent VaultRequest's buttons send.
	const intentFor = (action: 'approve' | 'deny') =>
		safeRequest ? VaultFactory(action, decisionBody(safeRequest), now) : null;
	const decisionReady = $derived(intentFor('approve') !== null);
	function decide(action: 'approve' | 'deny') {
		const intent = intentFor(action);
		if (!intent) return;
		onDecision?.(intent);
		(action === 'approve' ? onApprove : onDeny)?.(intent.id);
	}
	const safeSecret = $derived(isOwnerAuthorized ? pickSecret(secretRequirement) : null);
	const safeSaved = $derived(isOwnerAuthorized ? pickSaved(secretSaved) : null);
	const safeBrowser = $derived(
		isOwnerAuthorized && secureBrowser && typeof secureBrowser === 'object' ? secureBrowser : null
	);
	const statusTone = $derived(verifiedPending === 0 ? 'ready' : 'waiting');
	const statusWord = $derived(
		verifiedPending === undefined
			? 'Unavailable'
			: verifiedPending === 0
				? 'Clear'
				: `${verifiedPending} pending`
	);
	const subtitle = $derived(
		verifiedPending !== undefined
			? `${verifiedPending} ${verifiedPending === 1 ? 'request' : 'requests'} waiting · Agents never see a password, card or key.`
			: 'Agents never see a password, card or key. Passwords, cards and keys stay on your paired iPhone.'
	);
</script>

<hx-section
	class="oh-page vp-page"
	data-part="VaultPage"
	data-harness-component="vault-page"
	aria-label="Vault requests"
	aria-busy={loading ? 'true' : undefined}
>
	{#if !loading && !error && !(canShowRequests && safeRows.length === 0)}
		<hx-p class="vp-subtitle">{subtitle}</hx-p>
	{:else}
		<hx-div class="vp-subtitle-spacer" aria-hidden="true"></hx-div>
	{/if}
	{#if error}
		<hx-section class="vp-error-card" role="alert" aria-label="Vault error">
			<hx-h3>This page could not load</hx-h3>
			<hx-p>{error}</hx-p>
			{#if onRetry}
				<hx-button type="button" class="vp-retry" onclick={onRetry}>Try again</hx-button>
			{/if}
		</hx-section>
	{/if}

	{#if loading}
		<hx-p class="vp-sr" role="status">Loading redacted Vault requests…</hx-p>
		<hx-div class="vp-skeleton-grid" aria-hidden="true">
			{#each [1, 2, 3, 4, 5, 6] as slot (slot)}<hx-div class="vp-skeleton-card"></hx-div>{/each}
		</hx-div>
	{:else if !canShowRequests && !error}
		<ListGroup title="Waiting for you">
			<hx-div class="vp-status-row">
				<StatusLabel state={statusTone} label={statusWord} />
				<hx-p role="status">
					{#if verifiedPending === undefined}Request count unavailable. Check Vault on your paired
						iPhone.
					{:else if verifiedPending === 0}Nothing is waiting.
					{:else}{`${verifiedPending} ${verifiedPending === 1 ? 'request' : 'requests'} waiting for review.`}{/if}
				</hx-p>
			</hx-div>
			{#if canLaunch}<hx-button class="vp-open" type="button" onclick={open}>Open Vault</hx-button>
			{:else if verifiedPending}<hx-p class="vp-note"
					>Review {verifiedPending === 1 ? 'this request' : 'these requests'} in Vault on your paired iPhone.</hx-p
				>{/if}
		</ListGroup>
	{/if}

	{#if activeRequest !== undefined}
		<ListGroup title="Active request">
			<VaultRequest
				request={safeRequest}
				{now}
				verifiedDevice={isVerifiedNative}
				{decisionReady}
				onApprove={isVerifiedNative && (onApprove || onDecision) ? () => decide('approve') : undefined}
				onDeny={isVerifiedNative && (onDeny || onDecision) ? () => decide('deny') : undefined}
				onTakeOver={isOwnerAuthorized ? onTakeOver : undefined}
				onOpenNative={canLaunch ? open : undefined}
			/>
		</ListGroup>
	{/if}
	{#if secretRequirement !== undefined}
		<ListGroup title="Add to Vault">
			<SecretForm
				requirement={safeSecret}
				saved={safeSaved}
				verifiedDevice={isVerifiedNative}
				onSave={isVerifiedNative ? onSaveSecret : undefined}
				onScanCard={isVerifiedNative ? onScanCard : undefined}
				onOpenNative={canLaunch ? open : undefined}
			/>
		</ListGroup>
	{/if}
	{#if secureBrowser !== undefined}
		<ListGroup title="Secure browser">
			<SecureBrowser
				site={safeBrowser?.site ?? ''}
				timeLeft={safeBrowser?.timeLeft}
				status={safeBrowser?.status ?? 'unavailable'}
				computerLabel={safeBrowser?.computerLabel ?? ''}
				taskTitle={safeBrowser?.taskTitle ?? ''}
				error={safeBrowser?.error ?? ''}
				busy={Boolean(safeBrowser?.busy)}
				disabled={!isOwnerAuthorized}
				onHandBack={isOwnerAuthorized ? onHandBack : undefined}
				onStop={isOwnerAuthorized ? onStopBrowser : undefined}
			/>
		</ListGroup>
	{/if}
	{#if containerBrowser !== undefined}
		<!-- prettier-ignore -->
		<ContainerBrowserView {...(isOwnerAuthorized && containerBrowser) || { state: 'unavailable' }} disabled={!isOwnerAuthorized}
			onBack={isOwnerAuthorized ? onBrowserBack : undefined} onForward={isOwnerAuthorized ? onBrowserForward : undefined}
			onReload={isOwnerAuthorized ? onBrowserReload : undefined} onTakeOver={isOwnerAuthorized ? onTakeOverBrowser : undefined}
			onHandBack={isOwnerAuthorized ? onHandBack : undefined} onStop={isOwnerAuthorized ? onStopBrowser : undefined}
			onRestart={isOwnerAuthorized ? onRestartBrowser : undefined} />
	{/if}
	{#if !loading && !error && canShowRequests}
		<VaultPageRequests
			{selectedTab}
			{pendingRows}
			{historyRows}
			{visibleRows}
			{canLaunch}
			onSelectTab={(tab) => (chosenTab = tab)}
			onOpen={open}
		/>
	{:else if !loading && !error && hasRequestFeed}
		<ListGroup title="Requests">
			<EmptyMessage
				kind="empty"
				text={!isPaired
					? 'Pair your iPhone in Vault to view requests.'
					: 'Authorize on your paired iPhone to view Vault requests.'}
			/>
		</ListGroup>
	{/if}
	{#if !loading && isOwnerAuthorized && (safeLogins.length > 0 || safeDecisions.length > 0)}
		<VaultPageSecondary logins={safeLogins} decisions={safeDecisions} {onToggleLogin} />
	{/if}
	{#if !loading && isOwnerAuthorized && safePairing.length > 0}
		<ListGroup title="Pairing requests">
			{#each safePairing as pair (pair.id)}
				<ListRow
					title={`Match code ${pair.code}`}
					quietLine={[
						pair.node,
						pair.status === 'approved' ? 'Approved' : 'Pending on iPhone'
					].join(' · ')}
					dotColor={pair.status === 'approved' ? 'ok' : 'warn'}
					buttons={canLaunch && pair.status === 'pending' ? [{ label: 'Review on iPhone' }] : []}
					buttonTapped={canLaunch ? () => open?.() : undefined}
				/>
			{/each}
		</ListGroup>
	{/if}
</hx-section>
<style>
	.vp-subtitle {
		margin: 0;
		font-size: var(--hx-type-size-compact-plus);
		line-height: var(--hx-style-leading-normal);
	}
	.vp-subtitle-spacer {
		height: 20px;
	}
	.vp-error-card {
		background: var(--hx-color-surface-raised);
		border-radius: var(--hx-radius-xlarge);
		padding: var(--hx-space-14);
	}
	.vp-retry {
		background: var(--hx-color-primary);
		border-radius: var(--hx-radius-pill);
		height: 40px;
		padding: 0 var(--hx-space-12);
		font-size: var(--hx-type-size-compact);
		font-weight: var(--hx-style-weight-semibold);
	}
	.vp-page :global(.oh-group-head){padding-bottom:var(--hx-space-10)}
	.vp-page :global(.oh-group){background:var(--hx-color-surface-raised);border-radius:var(--hx-radius-xlarge)}
	.vp-page :global(.oh-group .t strong){font-size:var(--hx-type-size-setting);font-weight:var(--hx-style-weight-semibold);line-height:var(--hx-style-leading-normal)}
	.vp-page :global(.oh-group .t .sub){font-size:var(--hx-type-size-compact-plus);line-height:var(--hx-style-leading-normal);margin-top:var(--hx-space-2)}
	.vp-page :global(.li){display:flex;flex-wrap:nowrap;gap:var(--hx-space-12);align-items:center;padding:var(--hx-space-12) 0}
	.vp-page :global(.vp-decision-row){display:flex;flex-wrap:nowrap;gap:var(--hx-space-12);align-items:center;padding:var(--hx-space-12) 0}
	.vp-page :global(.actions){width:auto;margin:0;flex-wrap:nowrap;white-space:nowrap}
	.vp-page :global(.actions button){background:var(--hx-color-primary);border-radius:var(--hx-radius-pill);height:40px;padding:0 var(--hx-space-12);font-size:var(--hx-type-size-compact);font-weight:var(--hx-style-weight-semibold)}
	.vp-page :global(.vp-toggle){width:46px;height:27px;border:0}
	.vp-page :global(.vp-toggle-knob){width:21px;height:21px;left:3px;top:3px}
	.vp-page :global(.vp-toggle[aria-checked="false"]){background:color-mix(in srgb,var(--hx-color-text) 8%,var(--hx-color-surface-raised));}
	.vp-page :global(.vp-toggle[aria-checked="false"] .vp-toggle-knob){background:var(--hx-color-text-muted)}
	.vp-page :global(.vp-toggle[aria-checked="true"] .vp-toggle-knob){transform:translateX(19px);background:var(--hx-color-surface)}
	@media (max-width: 640px) {
		.vp-page :global(.oh-group){padding:var(--hx-space-14)}
		.vp-page :global(.oh-two){grid-template-columns:1fr}
		.vp-page :global(.actions button){height:40px}
	}
	@media (min-width: 1000px) {
		.vp-page {gap:var(--hx-space-18);}
		.vp-page :global(.oh-group){padding:var(--hx-space-16)}
		.vp-page :global(.oh-two){display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:var(--hx-space-14)}
		.vp-page :global(.actions button){height:32px;min-height:32px}
	}
</style>
