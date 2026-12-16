<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_mygkvq3bci -->
<script lang="ts" module>
	import type { HubScope, PersonalAgentSummary } from './personalAgents.types';

	/** Two letters for the avatar: the first letters of the first two words, or the first two letters of one word. */
	export function agentInitials(name: string): string {
		const words = name.trim().split(/\s+/).filter(Boolean);
		if (words.length >= 2) return `${words[0][0]}${words[1][0]}`.toUpperCase();
		return (words[0] ?? '').slice(0, 2).toUpperCase();
	}

	/** Only the Both view says which area an agent belongs to. */
	export const showsAreaTag = (scope: HubScope): boolean => scope === 'both';

	/** The whole card is the one control: a click, or Enter or Space on it, opens the agent's chat. */
	export function openAgentChat(
		agentId: string,
		trigger: HTMLElement,
		onOpenChat: (agentId: string, trigger: HTMLElement) => void
	): void {
		onOpenChat(agentId, trigger);
	}

	/** The line under the name: what the agent is doing, then who it follows when anyone. */
	export const agentLine = (agent: PersonalAgentSummary): string =>
		agent.followsLabel ? `${agent.activity} · ${agent.followsLabel}` : agent.activity;
</script>

<script lang="ts">
	let {
		agent,
		scope,
		onOpenChat,
		onOpenDetail: _onOpenDetail
	}: {
		agent: PersonalAgentSummary;
		scope: HubScope;
		onOpenChat: (agentId: string, trigger: HTMLElement) => void;
		/** Reserved for the agent detail route; the card has no second control that would use it. */
		onOpenDetail?: (agentId: string) => void;
	} = $props();

	const tagged = $derived(showsAreaTag(scope));
</script>

<hx-li class="pa-agent">
	<hx-button
		type="button"
		class="pa-agent-hit"
		aria-label={`Open chat with ${agent.name}`}
		data-agent={agent.id}
		onclick={(event) => openAgentChat(agent.id, event.currentTarget, onOpenChat)}
	>
		<hx-span class="pa-avatar" data-tone={agent.status.tone} aria-hidden="true"
			>{agentInitials(agent.name)}</hx-span
		>
		<hx-span class="pa-who">
			<hx-span class="pa-name-line">
				<hx-span class="pa-name">{agent.name}</hx-span>
				<hx-span class="pa-chip" data-tone={agent.status.tone}>
					<hx-span class="pa-dot" aria-hidden="true"></hx-span>{agent.status.label}
				</hx-span>
			</hx-span>
			{#if tagged || agentLine(agent)}
				<hx-span class="pa-activity">
					{#if tagged}
						<hx-span class="pa-area" data-area={agent.area}>
							<hx-svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true">
								{#if agent.area === 'work'}
									<hx-svg-path
										d="M4 8h16a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1zM9 8V6a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M3 13h18"
									/>
								{:else}
									<hx-svg-path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20a7.5 7.5 0 0 1 15 0" />
								{/if}
							</hx-svg>
							{agent.area === 'work' ? 'Work' : 'Personal'}
						</hx-span>
					{/if}
					{#if agentLine(agent)}<hx-span class="pa-clip" title={agentLine(agent)}
							>{agentLine(agent)}</hx-span
						>{/if}
				</hx-span>
			{/if}
		</hx-span>
		<hx-svg class="pa-chev" viewBox="0 0 24 24" aria-hidden="true">
			<hx-svg-path d="M9 6l6 6-6 6" />
		</hx-svg>
	</hx-button>
</hx-li>
