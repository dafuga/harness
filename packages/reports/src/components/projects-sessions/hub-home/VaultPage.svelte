<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import EmptyMessage from './EmptyMessage.svelte';
	import ListGroup from './ListGroup.svelte';
	import ListRow from './ListRow.svelte';
	import StatusLabel from './StatusLabel.svelte';
	import '$reports/lib/styles/hub-home/opus-home.css';

	let {
		pending,
		open,
		paired,
		authorized,
		requests,
		initialTab = 'pending',
		loading = false,
		error = '',
		onRetry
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
		initialTab?: 'pending' | 'history';
		loading?: boolean;
		error?: string;
		onRetry?: () => void;
	} = $props();

	let chosenTab = $state<'pending' | 'history' | null>(null);
	const selectedTab = $derived(chosenTab ?? (initialTab === 'history' ? 'history' : 'pending'));
	const isPaired = $derived(paired !== false);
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
	const canShowRequests = $derived(authorized === true && isPaired && hasRequestFeed);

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

	const safeRows = $derived(
		canShowRequests && requests
			? requests.filter((item) => item && typeof item === 'object').map(projectRow)
			: []
	);
	const pendingRows = $derived(safeRows.filter((row) => row.status === 'Pending on iPhone'));
	const historyRows = $derived(safeRows.filter((row) => row.status !== 'Pending on iPhone'));
	const visibleRows = $derived(selectedTab === 'pending' ? pendingRows : historyRows);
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
					{verifiedPending === 1 ? 'request' : 'requests'} waiting for review.
				{/if}
			</hx-p>
		</hx-div>
		{#if canLaunch}
			<hx-button class="vp-open" type="button" onclick={open}>Open Vault</hx-button>
		{:else if verifiedPending}
			<hx-p class="vp-note"
				>Review {verifiedPending === 1 ? 'this request' : 'these requests'} in Vault on your paired iPhone.</hx-p
			>
		{/if}
	</ListGroup>

	{#if loading}
		<ListGroup title="Requests">
			<EmptyMessage kind="loading" text="Loading redacted Vault requests…" />
		</ListGroup>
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
		<ListGroup title="Requests">
			<EmptyMessage
				kind="empty"
				text={!isPaired
					? 'Pair your iPhone in Vault to view requests.'
					: 'Authorize on your paired iPhone to view Vault requests.'}
			/>
		</ListGroup>
	{/if}
</hx-section>

<style>
	.vp-status-row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 8px 12px;
		margin: 8px 0;
	}
	.vp-note {
		margin: 8px 0 0;
	}
	.vp-open,
	.vp-tabs button {
		font: inherit;
		font-weight: 600;
		cursor: pointer;
		border-radius: 24px;
		min-height: 44px;
		padding: 0 16px;
	}
	.vp-open {
		margin-top: 8px;
		background: var(--oh-warn);
		color: #241905;
		border: none;
	}
	.vp-tabs {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		margin-bottom: 8px;
	}
	.vp-tabs button {
		background: transparent;
		color: inherit;
		border: 1px solid var(--oh-line);
	}
	.vp-tabs button[aria-selected='true'] {
		background: var(--oh-line);
	}
	.vp-page :global(.actions button) {
		min-height: 44px;
	}
	.vp-page :global(.li:not(:has(.dot)) > .t) {
		padding-inline-start: 20px;
	}
</style>
