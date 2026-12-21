<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script module lang="ts">
	import { projectRequests } from '../../../lib/projects-sessions/hub-home/VaultFactory';
	import type { VaultRequestView } from './VaultRequest.types';
	import type { SecretKind, SecretRequirement, SecretSavedSummary } from './SecretForm.types';
	import type { SecureBrowserStatus } from './SecureBrowser.types';

	function redactText(value: unknown): string {
		if (typeof value !== 'string') return '';
		return value
			.replace(/Bearer\s+\S+/gi, '[redacted]')
			.replace(/(?:sk|pk|ghp|gho|xox[baprs]|AKIA)[A-Za-z0-9_-]{8,}/g, '[redacted]')
			.replace(/(?:password|secret|token|cvv|pin|key)\s*[:=]\s*\S+/gi, '[redacted]')
			.replace(/\b\d{12,19}\b/g, '[redacted]')
			.replace(/\s+/g, ' ')
			.trim()
			.slice(0, 80);
	}
	function projectRow(
		item: {
			id?: string;
			agent?: string;
			task?: string;
			status?: string;
			time?: string;
			outcome?: string;
		},
		index: number
	) {
		const raw = typeof item.status === 'string' ? item.status.trim().toLowerCase() : '';
		const status: 'Pending on iPhone' | 'Approved' | 'Denied' =
			raw === 'approved'
				? 'Approved'
				: raw === 'denied' || raw === 'rejected'
					? 'Denied'
					: 'Pending on iPhone';
		const out = typeof item.outcome === 'string' ? item.outcome.trim().toLowerCase() : '';
		const outcome =
			status === 'Pending on iPhone'
				? ''
				: out === 'expired'
					? 'Expired'
					: out === 'cancelled' || out === 'canceled'
						? 'Cancelled'
						: status === 'Approved'
							? 'Approved on iPhone'
							: 'Denied on iPhone';
		return {
			key: redactText(item.id) || `req-${index}`,
			agent: redactText(item.agent),
			task: redactText(item.task) || 'Vault request',
			status,
			time: redactText(item.time),
			outcome
		};
	}
	function pickPairing(rows: readonly unknown[] | undefined, now: number) {
		if (!Array.isArray(rows)) return [];
		try {
			return projectRequests([...rows], now);
		} catch {
			return [];
		}
	}
	function pickRequest(raw: VaultRequestView | null | undefined): VaultRequestView | null {
		if (!raw || typeof raw !== 'object') return null;
		return {
			id: raw.id,
			who: raw.who,
			what: raw.what,
			duration: raw.duration,
			expiresAt: raw.expiresAt,
			broker: raw.broker,
			accountLabel: raw.accountLabel,
			reason: raw.reason,
			mode: raw.mode,
			status: raw.status,
			code: raw.code
		};
	}
	function pickSecret(raw: SecretRequirement | null | undefined): SecretRequirement | null {
		if (!raw || typeof raw !== 'object') return null;
		return {
			id: raw.id,
			kind: raw.kind,
			label: raw.label,
			site: raw.site,
			accountHint: raw.accountHint,
			reason: raw.reason,
			destination: raw.destination
		};
	}
	function pickSaved(raw: SecretSavedSummary | null | undefined): SecretSavedSummary | null {
		if (!raw || typeof raw !== 'object') return null;
		return { id: raw.id, kind: raw.kind, label: raw.label, site: raw.site };
	}
</script>

<script lang="ts">
	import EmptyMessage from './EmptyMessage.svelte';
	import ListGroup from './ListGroup.svelte';
	import ListRow from './ListRow.svelte';
	import SecretForm from './SecretForm.svelte';
	import SecureBrowser from './SecureBrowser.svelte';
	import StatusLabel from './StatusLabel.svelte';
	import VaultRequest from './VaultRequest.svelte';
	import '$reports/lib/styles/hub-home/opus-home.css';

	let {
		pending,
		open,
		paired,
		authorized,
		requests,
		pairingRows,
		initialTab = 'pending',
		loading = false,
		error = '',
		now = Date.now(),
		verifiedDevice = false,
		activeRequest,
		secretRequirement,
		secretSaved = null,
		secureBrowser,
		onRetry,
		onApprove,
		onDeny,
		onDecision,
		onTakeOver,
		onSaveSecret,
		onScanCard,
		onHandBack,
		onStopBrowser
	}: {
		pending?: number;
		open?: () => void;
		paired?: boolean;
		authorized?: boolean;
		requests?: readonly {
			id?: string;
			agent?: string;
			task?: string;
			status?: string;
			time?: string;
			outcome?: string;
		}[];
		pairingRows?: readonly unknown[];
		initialTab?: 'pending' | 'history';
		loading?: boolean;
		error?: string;
		now?: number;
		verifiedDevice?: boolean;
		activeRequest?: VaultRequestView | null;
		secretRequirement?: SecretRequirement | null;
		secretSaved?: SecretSavedSummary | null;
		secureBrowser?: {
			site?: string;
			timeLeft?: number | string;
			status?: SecureBrowserStatus | string;
			computerLabel?: string;
			taskTitle?: string;
			error?: string;
			busy?: boolean;
		} | null;
		onRetry?: () => void;
		onApprove?: (id: string) => void;
		onDeny?: (id: string) => void;
		onDecision?: (intent: {
			action: 'approve' | 'deny';
			id: string;
			code: string;
			expiresAt: number;
		}) => void;
		onTakeOver?: (id: string) => void;
		onSaveSecret?: (submission: {
			id?: string;
			kind: SecretKind;
			label: string;
			site?: string;
			value: string;
		}) => void | Promise<void>;
		onScanCard?: () => void;
		onHandBack?: () => void;
		onStopBrowser?: () => void;
	} = $props();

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
</script>

<hx-section
	class="oh-page vp-page"
	data-part="VaultPage"
	data-harness-component="vault-page"
	aria-label="Vault requests"
	aria-busy={loading ? 'true' : undefined}
>
	<hx-p
		>Agents never see a password, card or key. Passwords, cards and keys stay on your paired iPhone.</hx-p
	>
	{#if error}<EmptyMessage kind="error" text={error} retry={onRetry} />{/if}

	<ListGroup title="Waiting for you">
		<hx-div class="vp-status-row">
			<StatusLabel state={statusTone} label={statusWord} />
			<hx-p role="status">
				{#if verifiedPending === undefined}Request count unavailable. Check Vault on your paired
					iPhone.
				{:else if verifiedPending === 0}Nothing is waiting.
				{:else}{verifiedPending}
					{verifiedPending === 1 ? 'request' : 'requests'} waiting for review.{/if}
			</hx-p>
		</hx-div>
		{#if canLaunch}<hx-button class="vp-open" type="button" onclick={open}>Open Vault</hx-button>
		{:else if verifiedPending}<hx-p class="vp-note"
				>Review {verifiedPending === 1 ? 'this request' : 'these requests'} in Vault on your paired iPhone.</hx-p
			>{/if}
	</ListGroup>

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
	{#if loading}
		<ListGroup title="Requests"
			><EmptyMessage kind="loading" text="Loading redacted Vault requests…" /></ListGroup
		>
	{:else if canShowRequests}
		<ListGroup title="Requests">
			<hx-div class="vp-tabs" role="tablist" aria-label="Vault request views">
				<hx-button
					type="button"
					role="tab"
					aria-selected={selectedTab === 'pending'}
					data-tab="pending"
					onclick={() => (chosenTab = 'pending')}>Pending ({pendingRows.length})</hx-button
				>
				<hx-button
					type="button"
					role="tab"
					aria-selected={selectedTab === 'history'}
					data-tab="history"
					onclick={() => (chosenTab = 'history')}>History ({historyRows.length})</hx-button
				>
			</hx-div>
			<hx-div
				role="tabpanel"
				aria-label={selectedTab === 'pending' ? 'Pending requests' : 'Request history'}
			>
				{#each visibleRows as row (row.key)}
					<ListRow
						title={row.task}
						quietLine={[row.agent, row.time, row.outcome || row.status].filter(Boolean).join(' · ')}
						dotColor={row.status === 'Pending on iPhone'
							? 'warn'
							: row.status === 'Approved'
								? 'ok'
								: undefined}
						buttons={canLaunch && row.status === 'Pending on iPhone'
							? [{ label: 'Review on iPhone' }]
							: []}
						buttonTapped={canLaunch ? () => open?.() : undefined}
					/>
				{:else}
					<EmptyMessage
						kind="empty"
						text={selectedTab === 'pending'
							? 'No pending requests waiting on your iPhone.'
							: 'No completed Vault requests yet.'}
					/>
				{/each}
			</hx-div>
		</ListGroup>
	{:else if hasRequestFeed}
		<ListGroup title="Requests"
			><EmptyMessage
				kind="empty"
				text={!isPaired
					? 'Pair your iPhone in Vault to view requests.'
					: 'Authorize on your paired iPhone to view Vault requests.'}
			/></ListGroup
		>
	{/if}
	{#if isOwnerAuthorized && safePairing.length > 0}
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
	.vp-status-row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--hx-space-8) var(--hx-space-12);
		margin: var(--hx-space-8) 0;
	}
	.vp-note {
		margin: var(--hx-space-8) 0 0;
	}
	.vp-open,
	.vp-tabs button {
		font: inherit;
		font-weight: var(--hx-style-weight-semibold);
		cursor: pointer;
		border-radius: var(--hx-radius-pill);
		min-height: 44px;
		padding: 0 var(--hx-space-16);
	}
	.vp-open {
		margin-top: var(--hx-space-8);
		background: var(--hx-color-primary);
		color: var(--hx-color-primary-contrast);
		border: none;
	}
	.vp-tabs {
		display: flex;
		flex-wrap: wrap;
		gap: var(--hx-space-8);
		margin-bottom: var(--hx-space-8);
	}
	.vp-tabs button {
		background: transparent;
		color: inherit;
		border: var(--hx-border-thin) solid var(--oh-line);
	}
	.vp-tabs button[aria-selected='true'] {
		background: var(--oh-line);
	}
	.vp-page :global(.actions button) {
		min-height: 44px;
	}
	.vp-page :global(.li:not(:has(.dot)) > .t) {
		padding-inline-start: var(--hx-space-20);
	}
</style>
