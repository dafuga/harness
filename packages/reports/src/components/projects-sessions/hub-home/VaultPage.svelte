<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import EmptyMessage from './EmptyMessage.svelte';
	import ListGroup from './ListGroup.svelte';
	import ListRow from './ListRow.svelte';
	import SecretForm from './SecretForm.svelte';
	import SecureBrowser from './SecureBrowser.svelte';
	import StatusLabel from './StatusLabel.svelte';
	import VaultPageRequests from './VaultPageRequests.svelte';
	import VaultPageSecondary from './VaultPageSecondary.svelte';
	import VaultRequest from './VaultRequest.svelte';
	import {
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
		onScanCard, onHandBack, onStopBrowser, onToggleLogin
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
				onApprove={isVerifiedNative ? onApprove : undefined}
				onDeny={isVerifiedNative ? onDeny : undefined}
				onDecision={isVerifiedNative ? onDecision : undefined}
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
		font-size: 13.5px;
		line-height: 1.5;
	}
	.vp-subtitle-spacer {
		height: 20px;
	}
	.vp-error-card {
		background: var(--hx-color-surface-raised);
		border-radius: 16px;
		padding: 14px;
	}
	.vp-retry {
		background: var(--hx-color-primary);
		border-radius: 999px;
		height: 40px;
		padding: 0 12px;
		font-size: 13px;
		font-weight: 600;
	}
	@media (min-width: 1000px) {
		:global(.hs-shell[data-page="vault"] .hs-content) {
			padding-inline: 28px;
		}
		.vp-page :global(.oh-group) {
			padding: 16px;
		}
		.vp-page :global(.oh-two) {
			display: grid;
			grid-template-columns: 1fr 1fr;
			gap: 14px;
		}
		.vp-page :global(.oh-group:first-child) {
			grid-column: 1 / -1;
		}
	}
	@media (max-width: 640px) {
		:global(.hs-shell[data-page="vault"] .hs-content) {
			gap: 8px;
		}
		:global(.hs-shell[data-page="vault"] .hs-content > .hs-page-head) {
			box-sizing: border-box;
			width: auto;
			height: 58px;
			margin: -8px -16px 0;
			padding: 10px 16px 4px;
		}
		:global(.hs-shell[data-page="vault"] .hs-content > .hs-page-head .hs-page-title) {
			font-size: 17.5px;
			font-weight: 700;
			line-height: 1.5;
		}
		:global(.hs-shell[data-page="vault"] .hs-content > .hs-page-head .hs-phone-title) {
			font-size: 17.5px;
			font-weight: 700;
			line-height: 1.5;
		}
		:global(.hs-shell[data-page="vault"] .hs-content .hs-page-title) {
			font-size: 17.5px;
			font-weight: 700;
			line-height: 1.5;
		}
		:global(.hs-shell[data-page="vault"] .hs-content .hs-phone-title) {
			font-size: 17.5px;
			font-weight: 700;
			line-height: 1.5;
		}
		.vp-page :global(.oh-two) {
			grid-template-columns: 1fr;
		}
	}
	.vp-page .oh-group-head {
		padding-bottom: 10px;
	}
	.vp-page :global(.oh-group-head) {
		padding-bottom: 10px;
	}
	.vp-page .oh-group {
		background: var(--hx-color-surface-raised);
		border-radius: 16px;
		padding: 14px;
	}
	.vp-page :global(.oh-group) {
		background: var(--hx-color-surface-raised);
		border-radius: 16px;
		padding: 14px;
	}
	.vp-page .oh-group .t strong {
		font-size: 14.5px;
		font-weight: 700;
		line-height: 1.5;
	}
	.vp-page :global(.oh-group .t strong) {
		font-size: 14.5px;
		font-weight: 700;
		line-height: 1.5;
	}
	.vp-page .oh-group .t .sub {
		font-size: 13.5px;
		line-height: 1.5;
		margin-top: 3px;
	}
	.vp-page :global(.oh-group .t .sub) {
		font-size: 13.5px;
		line-height: 1.5;
		margin-top: 3px;
	}
	.vp-page :global(.li) {
		display: flex;
		flex-wrap: nowrap;
		gap: 12px;
		align-items: center;
		padding: 12px 0;
	}
	.vp-page :global(.vp-decision-row) {
		display: flex;
		flex-wrap: nowrap;
		gap: 12px;
		align-items: center;
		padding: 12px 0;
	}
	.vp-page :global(.actions) {
		width: auto;
		margin: 0;
		flex-wrap: nowrap;
		white-space: nowrap;
	}
	.vp-page :global(.actions button) {
		background: var(--hx-color-primary);
		border-radius: 999px;
		height: 40px;
		padding: 0 12px;
		font-size: 13px;
		font-weight: 600;
	}
	.vp-page :global(.vp-switch) {
		width: 46px;
		height: 27px;
		border: 0;
	}
	.vp-page :global(.switch) {
		width: 46px;
		height: 27px;
		border: 0;
	}
	.vp-page :global(.vp-switch-knob) {
		width: 21px;
		height: 21px;
		top: 3px;
		left: 3px;
	}
	.vp-page :global(.switch-knob) {
		width: 21px;
		height: 21px;
		top: 3px;
		left: 3px;
	}
	.vp-page :global(.vp-switch[aria-checked="true"] .vp-switch-knob) {
		transform: translateX(19px);
		background: #191919;
	}
	.vp-page :global(.switch[aria-checked="true"] .switch-knob) {
		transform: translateX(19px);
		background: #191919;
	}
	.vp-page :global(.vp-switch input:checked + .vp-switch-knob) {
		transform: translateX(19px);
		background: #191919;
	}
	.vp-page :global(.switch input:checked + .switch-knob) {
		transform: translateX(19px);
		background: #191919;
	}
</style>
