<script lang="ts">
	let { selectedTab = "", approvalGuidance = "", reviewLabel = "", vaultAvailable = false, requests = [] }: { selectedTab: string; approvalGuidance: string; reviewLabel: string; vaultAvailable: boolean; requests: { agent: string; task: string; status: string; time: string; outcome: string }[] } = $props();

	const isHistory = $derived(selectedTab === "History" || selectedTab === "history");
	const isPending = $derived(!isHistory);
</script>

<div class="vault-view" data-part="vault-heading-controls">
	<header class="vault-header">
		<div class="vault-title-group">
			<h1 class="vault-heading">Vault</h1>
			<p class="vault-guidance" data-field="approvalGuidance">{approvalGuidance}</p>
		</div>

		<div class="vault-controls">
			<button type="button" class="back-link" data-back data-action="onBack">
				<svg class="arrow-icon" viewBox="0 0 16 16" fill="none" aria-hidden="true">
					<path d="M10.5 8H3.5M3.5 8L6.5 5M3.5 8L6.5 11" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" />
				</svg>
				<span>Back to Home</span>
			</button>

			<div class="tab-switch" role="group" aria-label="Request view">
				<button
					type="button"
					class="tab-btn"
					class:active={isPending}
					aria-pressed={isPending}
					data-action="onPending"
					data-field="selectedTab"
				>
					Pending
				</button>
				<button
					type="button"
					class="tab-btn"
					class:active={isHistory}
					aria-pressed={isHistory}
					disabled
					data-action="onHistory"
				>
					History
				</button>
			</div>
		</div>
	</header>

	<section class="vault-grid-section" data-field="vaultAvailable" data-available={vaultAvailable}>
		{#if isHistory}
			<div class="empty-state">
				<p class="empty-title">History unavailable</p>
				<p class="empty-copy">No request history is supplied on the web.</p>
			</div>
		{:else if requests.length === 0}
			<div class="empty-state">
				<p class="empty-title">{vaultAvailable ? "No pending requests" : "Vault summaries unavailable"}</p>
				<p class="empty-copy">{approvalGuidance}</p>
			</div>
		{:else}
			<div class="requests-grid">
				{#each requests as req, i}
					<article class="request-card" class:featured={i === 0}>
						<div class="card-top">
							<div class="agent-row">
								<span class="icon-tile" aria-hidden="true">
									<svg viewBox="0 0 16 16" fill="none">
										<rect x="2.75" y="3.25" width="10.5" height="9.5" rx="1.75" stroke="currentColor" stroke-width="1.25" />
										<path d="M5.25 6.25H10.75M5.25 8.5H9.25" stroke="currentColor" stroke-width="1.25" stroke-linecap="round" />
									</svg>
								</span>
								<div class="agent-meta">
									<span class="agent-name">{req.agent}</span>
									<span class="request-status" class:featured-status={i === 0}>{req.status}</span>
								</div>
							</div>
							{#if req.time || req.outcome}
								<div class="meta-row">
									{#if req.time}<span class="meta-item">{req.time}</span>{/if}
									{#if req.outcome}<span class="meta-item">{req.outcome}</span>{/if}
								</div>
							{/if}
						</div>

						<div class="card-bottom">
							<p class="task-title">{req.task}</p>
							<button
								type="button"
								class="review-btn"
								class:featured-btn={i === 0}
								disabled
								data-action="onReview"
								data-field="reviewLabel"
							>
								<span>{reviewLabel}</span>
								<svg class="arrow-icon" viewBox="0 0 16 16" fill="none" aria-hidden="true">
									<path d="M3.5 8H12.5M12.5 8L9.5 5M12.5 8L9.5 11" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" />
								</svg>
							</button>
						</div>
					</article>
				{/each}
			</div>
		{/if}
	</section>
</div>

<style>
	.vault-view {
		font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
		color: #141824;
		background-color: #f2efe3;
		width: 100%;
		box-sizing: border-box;
	}

	.vault-header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 16px;
		margin-bottom: 24px;
	}

	.vault-title-group {
		min-width: 0;
	}

	.vault-heading {
		margin: 0;
		font-size: 30px;
		line-height: 1.15;
		font-weight: 700;
		letter-spacing: -0.02em;
		color: #141824;
	}

	.vault-guidance {
		margin: 6px 0 0;
		font-size: 13px;
		line-height: 1.4;
		color: #5f5c52;
	}

	.vault-controls {
		display: flex;
		align-items: center;
		gap: 16px;
		flex-shrink: 0;
	}

	.back-link {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		background: transparent;
		border: 0;
		padding: 6px 4px;
		font-family: inherit;
		font-size: 13px;
		font-weight: 500;
		color: #4b4942;
		cursor: pointer;
	}

	.arrow-icon {
		width: 14px;
		height: 14px;
		flex-shrink: 0;
	}

	.tab-switch {
		display: inline-flex;
		align-items: center;
		padding: 3px;
		border-radius: 9999px;
		background-color: #f7f6f2;
		border: 1px solid #dedbd0;
	}

	.tab-btn {
		border: 0;
		border-radius: 9999px;
		background: transparent;
		padding: 7px 18px;
		font-family: inherit;
		font-size: 13px;
		font-weight: 600;
		color: #5f5c52;
		cursor: pointer;
	}

	.tab-btn.active {
		background-color: #ffffff;
		color: #141824;
		box-shadow: 0 1px 2px rgba(20, 24, 36, 0.08);
	}

	.tab-btn:disabled {
		cursor: not-allowed;
		opacity: 0.72;
	}

	.requests-grid {
		display: grid;
		grid-template-columns: repeat(4, minmax(0, 1fr));
		gap: 20px;
	}

	.request-card {
		display: flex;
		flex-direction: column;
		justify-content: space-between;
		min-height: 224px;
		padding: 18px;
		border-radius: 16px;
		background-color: #f4f4f6;
		border: 1px solid #e2e1dc;
		box-sizing: border-box;
	}

	.request-card.featured {
		background: linear-gradient(180deg, #fcf0c7 0%, #ffffff 55%);
		border: 1.5px solid #ebbf42;
	}

	.card-top {
		display: flex;
		flex-direction: column;
		gap: 10px;
	}

	.agent-row {
		display: flex;
		align-items: center;
		gap: 10px;
		min-width: 0;
	}

	.icon-tile {
		width: 34px;
		height: 34px;
		border-radius: 10px;
		background-color: #ffffff;
		border: 1px solid #e4e2db;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		color: #2f3340;
		flex-shrink: 0;
	}

	.icon-tile svg {
		width: 16px;
		height: 16px;
	}

	.agent-meta {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}

	.agent-name {
		font-size: 13px;
		font-weight: 600;
		line-height: 1.3;
		color: #141824;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.request-status {
		font-size: 11px;
		line-height: 1.3;
		color: #6b6e76;
	}

	.request-status.featured-status {
		color: #9e7614;
	}

	.meta-row {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		font-size: 11px;
		color: #6b6e76;
	}

	.card-bottom {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 14px;
		margin-top: 24px;
	}

	.task-title {
		margin: 0;
		font-size: 18px;
		line-height: 1.25;
		font-weight: 700;
		color: #141824;
	}

	.review-btn {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		padding: 8px 14px;
		border-radius: 9999px;
		background-color: #ffffff;
		border: 1px solid #d5d4ce;
		font-family: inherit;
		font-size: 12px;
		font-weight: 600;
		color: #141824;
	}

	.review-btn.featured-btn {
		background-color: #f0c243;
		border-color: #f0c243;
		color: #141824;
	}

	.review-btn:disabled {
		cursor: not-allowed;
		opacity: 0.92;
	}

	.empty-state {
		padding: 28px 20px;
		border-radius: 16px;
		background-color: #f7f6f2;
		border: 1px solid #e2e1dc;
	}

	.empty-title {
		margin: 0;
		font-size: 15px;
		font-weight: 600;
		color: #141824;
	}

	.empty-copy {
		margin: 6px 0 0;
		font-size: 13px;
		color: #5f5c52;
	}

	@media (max-width: 1024px) {
		.vault-header {
			flex-direction: column;
			align-items: stretch;
			gap: 16px;
		}

		.vault-controls {
			width: 100%;
			justify-content: space-between;
		}

		.requests-grid {
			grid-template-columns: repeat(2, minmax(0, 1fr));
			gap: 16px;
		}
	}

	@media (max-width: 600px) {
		.vault-heading {
			font-size: 26px;
		}

		.vault-controls {
			flex-direction: column;
			align-items: stretch;
			gap: 12px;
		}

		.back-link {
			align-self: flex-start;
		}

		.tab-switch {
			width: 100%;
			display: flex;
		}

		.tab-btn {
			flex: 1;
			text-align: center;
		}

		.requests-grid {
			grid-template-columns: repeat(2, minmax(0, 1fr));
			gap: 12px;
		}

		.request-card {
			min-height: 164px;
			padding: 12px;
			border-radius: 14px;
		}

		.icon-tile {
			width: 26px;
			height: 26px;
			border-radius: 7px;
		}

		.icon-tile svg {
			width: 13px;
			height: 13px;
		}

		.agent-name {
			font-size: 12px;
		}

		.task-title {
			font-size: 14px;
		}

		.review-btn {
			padding: 6px 11px;
			font-size: 11px;
		}
	}
</style>
