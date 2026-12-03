<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_wse4gkase5 -->
<script lang="ts" module>
	import type { PersonalAgentDetail, PersonalToolKind } from './personalAgents.types';

	export const countLabel = (count: number, one: string, many: string): string =>
		`${count} ${count === 1 ? one : many}`;

	/** The numbers the summary line and the section headings show for one agent. */
	export function detailCounts(agent: PersonalAgentDetail) {
		return {
			people: agent.follows.length,
			tools: agent.tools.filter((tool) => tool.connected).length,
			channels: agent.channels.length,
			tasks: agent.tasks.length
		};
	}

	/** e.g. "Follows 1 person · 3 tools · in 2 channels". */
	export function summaryLine(agent: PersonalAgentDetail): string {
		const counts = detailCounts(agent);
		return [
			`Follows ${countLabel(counts.people, 'person', 'people')}`,
			countLabel(counts.tools, 'tool', 'tools'),
			`in ${countLabel(counts.channels, 'channel', 'channels')}`
		].join(' · ');
	}

	/** Runs one removal and reports whether it went through, so the page can show a failure instead of throwing. */
	export async function removeChannel(
		channelId: string,
		onRemoveChannel: (channelId: string) => Promise<void>
	): Promise<boolean> {
		try {
			await onRemoveChannel(channelId);
			return true;
		} catch {
			return false;
		}
	}

	export const PRIVACY_NOTE =
		'Tools read on your own Mac. Anything the agent wants to send comes to you as a Send card first.';
</script>

<script lang="ts">
	import { PERSONAL_TOOL_LABELS } from './personalAgents.labels';

	let {
		agent,
		onBack,
		onOpenChat,
		onAddTool,
		onAddChannel,
		onRemoveChannel,
		onConnectTool
	}: {
		agent: PersonalAgentDetail;
		onBack: () => void;
		onOpenChat: (agentId: string) => void;
		/** Left out where this surface cannot save the change; its control is then not shown. */
		onAddTool?: () => void;
		onAddChannel?: () => void;
		onRemoveChannel?: (channelId: string) => Promise<void>;
		/** Connects a tool that is not connected yet; without it the Connect button is disabled. */
		onConnectTool?: (kind: PersonalToolKind) => void;
	} = $props();

	const counts = $derived(detailCounts(agent));
	let removing = $state<string | null>(null);
	let removeFailed = $state(false);

	async function remove(channelId: string) {
		if (!onRemoveChannel) return;
		removing = channelId;
		removeFailed = !(await removeChannel(channelId, onRemoveChannel));
		removing = null;
	}
</script>

<hx-section class="pa-detail" aria-labelledby="pa-detail-title">
	<hx-header class="pa-detail-head">
		<hx-h1 class="pa-detail-title" id="pa-detail-title">
			<hx-button type="button" class="pa-crumb" onclick={onBack}>Agents</hx-button>
			<hx-span class="pa-crumb-sep" aria-hidden="true">/</hx-span>
			{agent.name}
		</hx-h1>
		<hx-div class="pa-detail-actions">
			<hx-span class="pa-area" data-area={agent.area}
				>{agent.area === 'work' ? 'Work' : 'Personal'}</hx-span
			>
			<hx-span class="pa-muted">{summaryLine(agent)}</hx-span>
			<hx-button type="button" class="pa-btn pa-btn-primary" onclick={() => onOpenChat(agent.id)}
				>Open chat</hx-button
			>
		</hx-div>
	</hx-header>

	<hx-div class="pa-detail-grid">
		<hx-div class="pa-stack">
			<hx-section class="pa-panel">
				<hx-div class="pa-panel-head"><hx-h2 class="pa-panel-title">What it does</hx-h2></hx-div>
				<hx-p class="pa-prose">{agent.instructions}</hx-p>
				<hx-span class="pa-label">Follows</hx-span>
				<hx-div class="pa-chips">
					{#each agent.follows as person (person.id)}
						<hx-span class="pa-person-chip">{person.name}</hx-span>
					{:else}
						<hx-span class="pa-muted">Nobody yet</hx-span>
					{/each}
				</hx-div>
			</hx-section>

			<hx-section class="pa-panel">
				<hx-div class="pa-panel-head">
					<hx-h2 class="pa-panel-title">Channels</hx-h2>
					<hx-span class="pa-muted">In {counts.channels}</hx-span>
					{#if onAddChannel}
						<hx-button type="button" class="pa-link" onclick={onAddChannel}>Add to channel</hx-button
						>
					{/if}
				</hx-div>
				<hx-ul class="pa-rows">
					{#each agent.channels as channel (channel.id)}
						<hx-li class="pa-row">
							<hx-div class="pa-row-text">
								<hx-span class="pa-row-title">{channel.title}</hx-span>
								<hx-span class="pa-row-meta">{channel.detail}</hx-span>
							</hx-div>
							{#if onRemoveChannel}
								<hx-button
									type="button"
									class="pa-btn"
									disabled={removing === channel.id}
									onclick={() => remove(channel.id)}>Remove</hx-button
								>
							{/if}
						</hx-li>
					{:else}
						<hx-li class="pa-muted">Not in any group yet.</hx-li>
					{/each}
				</hx-ul>
				{#if removeFailed}
					<hx-p class="pa-error" role="alert">The group could not be removed. Try again.</hx-p>
				{/if}
			</hx-section>

			<hx-section class="pa-panel">
				<hx-div class="pa-panel-head">
					<hx-h2 class="pa-panel-title">Open tasks</hx-h2>
					<hx-span class="pa-muted">{counts.tasks}</hx-span>
				</hx-div>
				<hx-ul class="pa-rows">
					{#each agent.tasks as task (task.id)}
						<hx-li class="pa-row">
							<hx-div class="pa-row-text">
								<hx-span class="pa-row-title">{task.title}</hx-span>
								<hx-span class="pa-row-meta">{task.meta}</hx-span>
							</hx-div>
							<hx-span class="pa-chip" data-tone={task.status.tone}>
								<hx-span class="pa-dot" aria-hidden="true"></hx-span>{task.status.label}
							</hx-span>
						</hx-li>
					{:else}
						<hx-li class="pa-muted">No open tasks.</hx-li>
					{/each}
				</hx-ul>
			</hx-section>
		</hx-div>

		<hx-div class="pa-stack">
			<hx-section class="pa-panel">
				<hx-div class="pa-panel-head">
					<hx-h2 class="pa-panel-title">Tools</hx-h2>
					<hx-span class="pa-muted">{counts.tools} connected</hx-span>
					{#if onAddTool}
						<hx-button type="button" class="pa-link" onclick={onAddTool}>Give a tool</hx-button>
					{/if}
				</hx-div>
				<hx-ul class="pa-rows">
					{#each agent.tools as tool (tool.kind)}
						<hx-li class="pa-row">
							<hx-div class="pa-row-text">
								<hx-span class="pa-row-title">{PERSONAL_TOOL_LABELS[tool.kind]}</hx-span>
								<hx-span class="pa-row-meta">{tool.detail}</hx-span>
							</hx-div>
							{#if tool.connected}
								<hx-span class="pa-chip" data-tone="working">
									<hx-span class="pa-dot" aria-hidden="true"></hx-span>Connected
								</hx-span>
							{:else}
								<hx-button
									type="button"
									class="pa-btn"
									disabled={!onConnectTool}
									onclick={() => onConnectTool?.(tool.kind)}>Connect</hx-button
								>
							{/if}
						</hx-li>
					{/each}
				</hx-ul>
			</hx-section>
			<hx-p class="pa-note">{PRIVACY_NOTE}</hx-p>
		</hx-div>
	</hx-div>
</hx-section>
