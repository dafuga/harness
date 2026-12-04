<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	interface AgentRow {
		initials: string;
		avatarTone: 'success' | 'warning' | 'muted';
		name: string;
		status: string;
		detail: string;
		openLabel: string;
	}

	export const example: { agents: AgentRow[] } = {
		agents: [
			{
				initials: 'CS',
				avatarTone: 'success',
				name: 'Chief of Staff',
				status: 'Working',
				detail: 'Watching 9 sessions · Studio Mac',
				openLabel: 'Open chat'
			},
			{
				initials: 'AT',
				avatarTone: 'warning',
				name: 'Atlas',
				status: 'Needs you',
				detail: 'Asked: approve the release candidate?',
				openLabel: 'Open chat'
			},
			{
				initials: 'BI',
				avatarTone: 'success',
				name: 'Birch',
				status: 'Working',
				detail: 'Writing the onboarding · Laptop',
				openLabel: 'Open chat'
			},
			{
				initials: 'CE',
				avatarTone: 'success',
				name: 'Cedar',
				status: 'Working',
				detail: 'Fixing the sync error · Server',
				openLabel: 'Open chat'
			},
			{
				initials: 'DE',
				avatarTone: 'muted',
				name: 'Delta',
				status: 'Idle',
				detail: 'Last active 2 h ago',
				openLabel: 'Open chat'
			},
			{
				initials: 'RE',
				avatarTone: 'muted',
				name: 'Research',
				status: 'Offline',
				detail: 'Laptop is asleep',
				openLabel: 'Open chat'
			}
		]
	};
</script>

<script lang="ts">
	interface AgentRow {
		initials: string;
		avatarTone: 'success' | 'warning' | 'muted';
		name: string;
		status: string;
		detail: string;
		openLabel: string;
	}

	let { agents }: { agents: AgentRow[] } = $props();

	/** Colour class for a status pill; any label without a known colour keeps the muted style. */
	const statusClass = (status: string) => {
		const label = status.trim().toLowerCase();
		if (label === 'working') return 'tone-working';
		if (label === 'needs you') return 'tone-attention';
		return '';
	};
</script>

<hx-div class="agent-list" data-harness-component="agent-list">
	{#each agents as agent}
		<hx-article class="agent-card">
			<hx-div class="agent-head">
				<hx-span class="agent-avatar tone-{agent.avatarTone}">{agent.initials}</hx-span>
				<hx-div class="agent-text">
					<hx-div class="agent-name-row">
						<hx-span class="agent-name">{agent.name}</hx-span>
						<hx-span class="agent-status {statusClass(agent.status)}">{agent.status}</hx-span>
					</hx-div>
					<hx-div class="agent-detail">{agent.detail}</hx-div>
				</hx-div>
			</hx-div>
			<hx-button class="agent-open" type="button">{agent.openLabel}</hx-button>
		</hx-article>
	{/each}
</hx-div>

<style>
	.agent-list {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
		gap: 12px 14px;
	}

	.agent-card {
		display: flex;
		flex-direction: column;
		gap: 17px;
		box-sizing: border-box;
		min-width: 0;
		padding: 16px;
		border: 1px solid var(--hx-color-border);
		border-radius: 10px;
		background: var(--hx-color-surface);
	}

	.agent-head {
		display: flex;
		align-items: center;
		gap: 12px;
		min-width: 0;
	}

	.agent-avatar {
		display: inline-flex;
		flex: 0 0 36px;
		align-items: center;
		justify-content: center;
		box-sizing: border-box;
		width: 36px;
		height: 36px;
		border: 1px solid var(--hx-color-border);
		border-radius: 999px;
		background: var(--hx-color-surface-raised);
		color: var(--hx-color-chip-grey-text);
		font-size: 12px;
		font-weight: 600;
		line-height: 1;
	}

	.agent-avatar.tone-success {
		border-color: var(--hx-color-success-line);
		background: var(--hx-color-selected);
		color: var(--hx-color-success-ink);
	}

	.agent-avatar.tone-warning {
		border-color: var(--hx-color-primary-line);
		background: var(--hx-color-background);
		color: var(--hx-color-warning);
	}

	.agent-text {
		display: flex;
		flex: 1 1 auto;
		flex-direction: column;
		min-width: 0;
	}

	.agent-name-row {
		display: flex;
		align-items: center;
		gap: 8px;
		height: 18px;
		min-width: 0;
	}

	.agent-name {
		color: var(--hx-color-text);
		font-size: 13px;
		font-weight: 600;
		line-height: 18px;
		white-space: nowrap;
	}

	.agent-status {
		display: inline-flex;
		flex: 0 0 auto;
		align-items: center;
		gap: 4px;
		box-sizing: border-box;
		height: 18px;
		padding: 0 7px;
		border-radius: 999px;
		background: var(--hx-color-surface-raised);
		color: var(--hx-color-text-muted);
		font-size: 11px;
		font-weight: 400;
		line-height: 18px;
		white-space: nowrap;
	}

	.agent-status::before {
		content: '';
		width: 6px;
		height: 6px;
		border-radius: 50%;
		background: currentColor;
	}

	.agent-status.tone-working {
		background: var(--hx-color-selected);
		color: var(--hx-color-success-ink);
	}

	.agent-status.tone-attention {
		background: var(--hx-color-background);
		color: var(--hx-color-warning);
	}

	.agent-detail {
		margin-top: 3px;
		overflow: hidden;
		color: var(--hx-color-text-muted);
		font-size: 12px;
		font-weight: 400;
		line-height: 16px;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.agent-open {
		box-sizing: border-box;
		width: 100%;
		height: 42px;
		min-width: 0;
		margin: 0;
		padding: 0 16px;
		border: 1px solid var(--hx-color-border-strong);
		border-radius: 8px;
		background: var(--hx-color-surface);
		color: var(--hx-color-text);
		font-family: inherit;
		font-size: 13px;
		font-weight: 400;
		line-height: 1;
		cursor: pointer;
	}
</style>
