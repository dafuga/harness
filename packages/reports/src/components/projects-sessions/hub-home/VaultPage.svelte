<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import EmptyMessage from './EmptyMessage.svelte';
	import ListGroup from './ListGroup.svelte';
	import ListRow from './ListRow.svelte';
	import SecretForm from './SecretForm.svelte';
	import SecureBrowser from './SecureBrowser.svelte';
	import StatusLabel from './StatusLabel.svelte';
	import VaultPageDetail from './VaultPageDetail.svelte';
	import VaultPageHistory from './VaultPageHistory.svelte';
	import VaultPageRequests from './VaultPageRequests.svelte';
	import VaultPageSecondary from './VaultPageSecondary.svelte';
	import VaultRequest from './VaultRequest.svelte';
	import { VaultFactory } from '$reports/lib/projects-sessions/hub-home/VaultFactory';
	import {
		decisionBody, pickPairing, pickRequest, pickSaved, pickSavedCards,
		pickSavedLogins, pickSecret, projectRow, resolveDefaultTab,
		resolvePendingCount, resolveStatusWord, resolveVaultSubtitle
	} from './VaultPage';
	import type { VaultPageProps, VaultProjectedRow, VaultTab } from './VaultPage.types';
	import '$reports/lib/styles/hub-home/opus-home.css';
	import './VaultPage.css';

	let {
		pending, open, paired, authorized, requests, savedLogins, savedCards, recentDecisions,
		pairingRows, initialTab, initialSelectedKey = null, loading = false, error = '', now = Date.now(), verifiedDevice = false,
		activeRequest, secretRequirement, secretSaved = null, secureBrowser, onRetry, onApprove,
		onDeny, onRefuseRequest, onDecision, onTakeOver, onSaveSecret, onScanCard, onHandBack,
		onStopBrowser, onToggleLogin, onAddLogin, onAddCard
	}: VaultPageProps = $props();

	let chosenTab = $state<VaultTab | null>(null);
	let savedQuery = $state('');
	let chosenRequestKey = $state<string | null | undefined>(undefined);
	const selectedRequestKey = $derived(chosenRequestKey !== undefined ? chosenRequestKey : initialSelectedKey);
	const isPaired = $derived(paired !== false);
	const isOwnerAuthorized = $derived(authorized === true && isPaired);
	const isVerifiedNative = $derived(isOwnerAuthorized && verifiedDevice === true);
	const verifiedPending = $derived(resolvePendingCount(isPaired, authorized, pending));
	const canLaunch = $derived(Boolean(open && isPaired && authorized !== false));
	const hasRequestFeed = $derived(Array.isArray(requests));
	const canShowRequests = $derived(isOwnerAuthorized && hasRequestFeed);
	const safeRows = $derived(
		canShowRequests && requests ? requests.filter((i) => i && typeof i === 'object').map(projectRow) : []
	);
	const safeDecisions = $derived(
		isOwnerAuthorized && Array.isArray(recentDecisions)
			? recentDecisions.filter((i) => i && typeof i === 'object').map(projectRow)
			: []
	);
	const safeLogins = $derived(isOwnerAuthorized ? pickSavedLogins(savedLogins) : []);
	const safeCards = $derived(isOwnerAuthorized ? pickSavedCards(savedCards) : []);
	const safePairing = $derived(isOwnerAuthorized ? pickPairing(pairingRows, now) : []);
	const pendingRows = $derived(safeRows.filter((row) => row.status === 'Pending on iPhone'));
	const historyRows = $derived([...safeRows.filter((row) => row.status !== 'Pending on iPhone'), ...safeDecisions]);
	const hasTabContent = $derived(
		canShowRequests || safeLogins.length > 0 || safeCards.length > 0 || safeDecisions.length > 0
	);
	const defaultTab = $derived<VaultTab>(resolveDefaultTab(initialTab, pendingRows.length));
	const selectedTab = $derived<VaultTab>(chosenTab ?? defaultTab);
	const selectedRow = $derived<VaultProjectedRow | null>(
		selectedTab === 'requests' && selectedRequestKey
			? (pendingRows.find((r) => r.key === selectedRequestKey) ?? null)
			: null
	);
	const safeRequest = $derived(isOwnerAuthorized ? pickRequest(activeRequest) : null);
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
	const statusWord = $derived(resolveStatusWord(verifiedPending));
	const subtitle = $derived(resolveVaultSubtitle(verifiedPending));
</script>

<hx-section
	class={'oh-page vp-page' + (selectedRow ? ' has-detail' : '')}
	data-part="VaultPage"
	data-harness-component="vault-page"
	aria-label="Vault requests"
	aria-busy={loading ? 'true' : undefined}
>
	<hx-div class="vp-main">
		{#if !loading && !error}
			<hx-p class="vp-subtitle">{subtitle}</hx-p>
		{:else}
			<hx-div class="vp-subtitle-spacer" aria-hidden="true"></hx-div>
		{/if}
		{#if error}
			<hx-section class="vp-error-card" role="alert" aria-label="Vault error">
				<hx-h3>This page could not load</hx-h3>
				<hx-p>{error}</hx-p>
				{#if onRetry}<hx-button type="button" class="vp-retry" onclick={onRetry}>Try again</hx-button>{/if}
			</hx-section>
		{/if}
		{#if loading}
			<hx-p class="vp-sr" role="status">Loading redacted Vault requests…</hx-p>
			<hx-div class="vp-skeleton-grid" aria-hidden="true">
				{#each [1, 2, 3, 4, 5, 6] as slot (slot)}<hx-div class="vp-skeleton-card"></hx-div>{/each}
			</hx-div>
		{:else if !hasTabContent && !error}
			<ListGroup title="Waiting for you">
				<hx-div class="vp-status-row">
					<StatusLabel state={statusTone} label={statusWord} />
					<hx-p role="status">
						{#if verifiedPending === undefined}Request count unavailable. Check Vault on your paired iPhone.
						{:else if verifiedPending === 0}Nothing is waiting.
						{:else}{`${verifiedPending} ${verifiedPending === 1 ? 'request' : 'requests'} waiting for review.`}{/if}
					</hx-p>
				</hx-div>
				{#if canLaunch}<hx-button class="vp-open" type="button" onclick={open}>Open Vault</hx-button>
				{:else if verifiedPending}<hx-p class="vp-note">Review {verifiedPending === 1 ? 'this request' : 'these requests'} in Vault on your paired iPhone.</hx-p>{/if}
			</ListGroup>
		{/if}
		{#if activeRequest !== undefined}
			<ListGroup title="Active request">
				<VaultRequest request={safeRequest} {now} verifiedDevice={isVerifiedNative} {decisionReady}
					onApprove={isVerifiedNative && (onApprove || onDecision) ? () => decide('approve') : undefined}
					onDeny={isVerifiedNative && (onDeny || onDecision) ? () => decide('deny') : undefined}
					onTakeOver={isOwnerAuthorized ? onTakeOver : undefined} onOpenNative={canLaunch ? open : undefined} />
			</ListGroup>
		{/if}
		{#if secretRequirement !== undefined}
			<ListGroup title="Add to Vault">
				<SecretForm requirement={safeSecret} saved={safeSaved} verifiedDevice={isVerifiedNative}
					onSave={isVerifiedNative ? onSaveSecret : undefined} onScanCard={isVerifiedNative ? onScanCard : undefined}
					onOpenNative={canLaunch ? open : undefined} />
			</ListGroup>
		{/if}
		{#if !loading && !error && hasTabContent}
			<hx-div class="vp-bar">
				<hx-div class="vp-tabs" role="tablist" aria-label="Vault sections">
					<hx-button type="button" role="tab" aria-selected={selectedTab === 'requests'} data-tab="requests"
						onclick={() => (chosenTab = 'requests')}
						>{pendingRows.length > 0 ? `Requests ${pendingRows.length}` : 'Requests'}</hx-button
					>
					<hx-button type="button" role="tab" aria-selected={selectedTab === 'saved'} data-tab="saved"
						onclick={() => { chosenTab = 'saved'; chosenRequestKey = null; }}>Passwords and cards</hx-button>
					<hx-button type="button" role="tab" aria-selected={selectedTab === 'history'} data-tab="history"
						onclick={() => { chosenTab = 'history'; chosenRequestKey = null; }}>History</hx-button>
				</hx-div>
				{#if selectedTab === 'saved'}
					<hx-div class="vp-search-wrap" role="search">
						<hx-input
							type="search"
							class="vp-search"
							value={savedQuery}
							placeholder="Find a login or card"
							aria-label="Find a login or card"
							oninput={(event: Event) => (savedQuery = (event.currentTarget as HTMLInputElement).value)}
						/>
					</hx-div>
				{/if}
			</hx-div>
			<hx-div role="tabpanel" aria-label={selectedTab === 'requests' ? 'Pending requests' : selectedTab === 'saved' ? 'Passwords and cards' : 'Request history'}>
				{#if selectedTab === 'requests'}
					<VaultPageRequests {pendingRows} selectedKey={selectedRequestKey} {canLaunch}
						onSelectRow={(row) => (chosenRequestKey = row.key)} onOpen={open} />
				{:else if selectedTab === 'saved'}
					<VaultPageSecondary logins={safeLogins} cards={safeCards} query={savedQuery}
						{onToggleLogin}
						onAddLogin={onAddLogin ?? (canLaunch ? open : undefined)}
						onAddCard={onAddCard ?? (canLaunch ? open : undefined)} />
				{:else}
					<VaultPageHistory rows={historyRows} />
				{/if}
			</hx-div>
		{:else if !loading && !error && hasRequestFeed}
			<ListGroup title="Requests">
				<EmptyMessage kind="empty" text={!isPaired ? 'Pair your iPhone in Vault to view requests.' : 'Authorize on your paired iPhone to view Vault requests.'} />
			</ListGroup>
		{/if}
		{#if secureBrowser !== undefined}
			<ListGroup title="Protected browser">
				<SecureBrowser site={safeBrowser?.site ?? ''} timeLeft={safeBrowser?.timeLeft}
					status={safeBrowser?.status ?? 'unavailable'} computerLabel={safeBrowser?.computerLabel ?? ''}
					taskTitle={safeBrowser?.taskTitle ?? ''} error={safeBrowser?.error ?? ''}
					busy={Boolean(safeBrowser?.busy)} disabled={!isOwnerAuthorized}
					onHandBack={isOwnerAuthorized ? onHandBack : undefined} onStop={isOwnerAuthorized ? onStopBrowser : undefined} />
			</ListGroup>
		{/if}
		{#if !loading && isOwnerAuthorized && safePairing.length > 0}
			<ListGroup title="Pairing requests">
				{#each safePairing as pair (pair.id)}
					<ListRow title={`Match code ${pair.code}`}
						quietLine={[pair.node, pair.status === 'approved' ? 'Approved' : 'Pending on iPhone'].join(' · ')}
						dotColor={pair.status === 'approved' ? 'ok' : 'warn'}
						buttons={canLaunch && pair.status === 'pending' ? [{ label: 'Review on iPhone' }] : []}
						buttonTapped={canLaunch ? () => open?.() : undefined} />
				{/each}
			</ListGroup>
		{/if}
	</hx-div>
	{#if selectedRow}
		<VaultPageDetail
			row={selectedRow}
			{canLaunch}
			onClose={() => (chosenRequestKey = null)}
			onOpen={open}
			onRefuse={onRefuseRequest}
		/>
	{/if}
</hx-section>
