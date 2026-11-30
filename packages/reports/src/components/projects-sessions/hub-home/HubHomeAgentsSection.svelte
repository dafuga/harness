<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_dtsati3qlm -->
<script lang="ts">
	import Pill from '$reports/components/explorer-ui/explorer-kit/Pill.svelte';
	import type {
		HomeAgent,
		HomeChatReceipt,
		OpenHomeSection
	} from '$reports/lib/projects-sessions/hub-home/hubHome.types';
	import { areaOf, areaTag } from '$reports/lib/projects-sessions/hub-home/homeScope';
	import type { HomeScope } from '$reports/lib/projects-sessions/hub-home/homeScope.types';
	import { hubDockRequest } from './hubDockRequest.svelte';
	import { agentsSummary, chiefId, orderedAgents } from './hubHomeAgentCards';
	import { homeCosChat, provideHomeCosChat } from './hubHomeChatContext.svelte';
	import { agentActivity, agentLabels, initials, overviewTone } from './hubHomePresentation';
	import type { HomeView, SendHomeChat } from './hubHomeView.types';
	import { emptyArea } from './hubHomeScopeView';
	import HubHomeCosChat from './HubHomeCosChat.svelte';
	import HubHomeScopeTag from './HubHomeScopeTag.svelte';

	let {
		agents,
		view,
		scope = 'both',
		open,
		send,
		receipt,
		cards = true
	}: {
		/** The agents of the chosen area. */
		agents: HomeAgent[];
		/** The whole Home: the Chief of Staff chat answers every question, whatever is listed. */
		view: HomeView;
		scope?: HomeScope;
		/** Opens the agent in the Agents view on a page without the chat dock. */
		open: OpenHomeSection;
		send: SendHomeChat;
		receipt: (id: string) => Promise<HomeChatReceipt>;
		/** False on the Needs you page, which keeps only the Chief of Staff chat dialog. */
		cards?: boolean;
	} = $props();
	const chiefName = 'Chief of Staff';
	const cosChat = homeCosChat() ?? provideHomeCosChat();
	const chief = $derived(view.agents?.find((agent) => agent.id === chiefId));
	/** Chief of Staff is a work agent, so the Personal list leaves its card out. */
	const chiefListed = $derived(scope !== 'personal');
	const others = $derived(orderedAgents(agents.filter((agent) => agent.id !== chiefId)));
	const counted = $derived(chief || !chiefListed ? agents : []);

	/** Chat is one overlay: Chief of Staff has its own, every other agent uses the dock. */
	function chat(agentId: string, trigger: HTMLElement) {
		if (agentId === chiefId) cosChat.open(trigger);
		else if (hubDockRequest.available) hubDockRequest.open(agentId);
		else open('agents', agentId);
	}
</script>

{#snippet card(id: string, name: string, agent: HomeAgent | undefined)}
	<hx-li class="hh-agent-card" data-agent={id}>
		<hx-span class="hh-agent-avatar" data-state={agent?.state} aria-hidden="true"
			>{initials(name)}</hx-span
		>
		<hx-div class="hh-agent-who">
			<hx-div class="hh-agent-line">
				<hx-span class="hh-agent-name">{name}</hx-span>
				{#if agent}
					{@const tone = overviewTone(agent.state)}
					<Pill tone={`hh-tone po-state po-${tone}`} state={tone}>{agentLabels[agent.state]}</Pill>
				{/if}
			</hx-div>
			<hx-span class="hh-agent-meta">
				<HubHomeScopeTag area={areaTag(scope, agent ? areaOf(agent) : 'work')} />
				<hx-span class="hh-agent-activity" title={agent ? agentActivity(agent) : undefined}
					>{agent ? agentActivity(agent) : 'Status unavailable'}</hx-span
				>
			</hx-span>
		</hx-div>
		<hx-button
			type="button"
			class="po-action hh-agent-chat"
			aria-haspopup="dialog"
			aria-label={`Open chat with ${name}`}
			onclick={(event) => chat(id, event.currentTarget)}>Open chat</hx-button
		>
	</hx-li>
{/snippet}

{#if cards}
	<hx-section class="hh-agents-section" aria-labelledby="hh-agents-title">
		<hx-div class="hh-section-head">
			<hx-h2 class="hh-section-title" id="hh-agents-title">Agents</hx-h2>
			<hx-span class="hh-section-count">{agentsSummary(counted)}</hx-span>
		</hx-div>
		<!-- svelte-ignore a11y_no_noninteractive_tabindex (Keyboard users need to scroll a long agent list.) -->
		<hx-ul class="hh-agent-cards" aria-label="Agents" tabindex="0">
			{#if chiefListed}{@render card(chiefId, chiefName, chief)}{/if}
			{#each others as agent (agent.id)}
				{@render card(agent.id, agent.name, agent)}
			{:else}
				{#if !chiefListed}<hx-li class="hh-agents-empty">{emptyArea(scope, 'agents', '')}</hx-li
					>{/if}
			{/each}
		</hx-ul>
	</hx-section>
{/if}
<!-- The Chief of Staff chat itself; its old card is replaced by the first card above. -->
<HubHomeCosChat
	agent={chief}
	now={new Date(view.now).toISOString()}
	asks={view.openAsks}
	{send}
	{receipt}
	showCard={false}
/>
