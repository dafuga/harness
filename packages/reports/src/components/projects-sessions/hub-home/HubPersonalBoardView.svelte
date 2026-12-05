<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_p9bdview01 -->
<!-- @harness-uid u_3h3m3whgtd -->
<script lang="ts">
	import '$reports/lib/styles/hub-home/personal-workspace.css';
	import { filterByScope } from '$reports/lib/projects-sessions/hub-home/hubScope';
	import type { HubArea, HubScope } from '$reports/lib/projects-sessions/hub-home/hubScope.types';
	import type { HomeChatReceipt } from '$reports/lib/projects-sessions/hub-home/hubHome.types';
	import type { HomeOutgoingDraft } from './hubHomeOutgoingDraft.types';
	import type { HomeView, OpenHomeSection, SendHomeChat } from './hubHomeView.types';
	import HubHomeBoard from './HubHomeBoard.svelte';
	import HubReplyDetail from './HubReplyDetail.svelte';
	import HubReplyListCard from './HubReplyListCard.svelte';
	import type { HubReplyTask } from './hubReplyTasks.types';
	import type { PersonalWorkspaceActions } from './hubPersonalWorkspace.types';

	let {
		view,
		scope,
		replyPairs,
		open,
		send,
		receipt,
		onOpenChat,
		actions
	}: {
		view: HomeView;
		scope: HubScope;
		replyPairs: readonly { task: HubReplyTask; draft: HomeOutgoingDraft; area: HubArea }[];
		open: OpenHomeSection;
		send: SendHomeChat;
		receipt: (id: string) => Promise<HomeChatReceipt>;
		onOpenChat: (agentId: string) => void;
		actions: PersonalWorkspaceActions;
	} = $props();

	let selectedReplyId = $state<string | null>(null);
	const visibleReplies = $derived(filterByScope(replyPairs, scope, (pair) => pair.area));
	const openReplies = $derived(visibleReplies.filter((pair) => pair.draft.status === 'draft'));
	const doneReplies = $derived(visibleReplies.filter((pair) => pair.draft.status !== 'draft'));
	const selectedPair = $derived(
		replyPairs.find((pair) => pair.task.id === selectedReplyId) ?? null
	);
	const hasLivePersonalBoard = $derived.by(() => {
		const live = view.computers?.snapshot?.liveOverview;
		if (!live) return view.openAsks.some((ask) => ask.area === 'personal');
		const cards = live.board?.cards ?? [];
		return (
			cards.some((card) => (card.area ?? 'work') === 'personal') ||
			live.projects.some((project) => project.area === 'personal' && project.rows.length > 0) ||
			view.openAsks.some((ask) => ask.area === 'personal')
		);
	});
</script>

<hx-div class="hp-section" data-harness-component="personal-board-view">
	{#if openReplies.length}
		<hx-section class="hp-section" aria-label="Replies waiting for Send">
			<hx-div class="hp-section-head">
				<hx-h2 class="hp-section-title">Replies waiting for Send</hx-h2>
				<hx-span class="hp-section-meta">{openReplies.length} ready</hx-span>
			</hx-div>
			<hx-ul class="hp-reply-list" aria-label="Reply ready tasks">
				{#each openReplies as pair (pair.task.id)}
					<HubReplyListCard
						task={pair.task}
						draft={pair.draft}
						{scope}
						open={(task) => (selectedReplyId = task.id)}
						send={(version) => actions.sendDraft(version.id, version.revision)}
					/>
				{/each}
			</hx-ul>
		</hx-section>
	{/if}

	{#if doneReplies.length}
		<hx-section class="hp-section" aria-label="Sent and discarded replies">
			<hx-div class="hp-section-head">
				<hx-h2 class="hp-section-title">Completed replies</hx-h2>
				<hx-span class="hp-section-meta">{doneReplies.length}</hx-span>
			</hx-div>
			<hx-ul class="hp-reply-list" aria-label="Completed reply tasks">
				{#each doneReplies as pair (pair.task.id)}
					<HubReplyListCard
						task={pair.task}
						draft={pair.draft}
						{scope}
						open={(task) => (selectedReplyId = task.id)}
						send={(version) => actions.sendDraft(version.id, version.revision)}
					/>
				{/each}
			</hx-ul>
		</hx-section>
	{/if}

	{#if scope !== 'personal' || hasLivePersonalBoard}
		<HubHomeBoard {view} {scope} {open} {send} {receipt} />
	{:else if !visibleReplies.length}
		<hx-p class="hp-section-meta">No personal tasks open right now.</hx-p>
	{/if}

	{#if selectedPair}
		<hx-div class="hp-reply-drawer" role="dialog" aria-label="Reply task detail">
			<hx-div class="hp-reply-drawer-sheet">
				<HubReplyDetail
					task={selectedPair.task}
					draft={selectedPair.draft}
					{scope}
					onEdit={(version, body) => actions.editDraft(version.id, version.revision, body)}
					onSend={(version) => actions.sendDraft(version.id, version.revision)}
					onDiscard={(version) => actions.discardDraft(version.id, version.revision)}
					onOpenChat={(agentId) => {
						selectedReplyId = null;
						onOpenChat(agentId);
					}}
					onClose={() => (selectedReplyId = null)}
				/>
			</hx-div>
		</hx-div>
	{/if}
</hx-div>
