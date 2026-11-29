<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_ycw5bbrd23 -->
<script lang="ts">
	import { tick } from 'svelte';
	import type { HomeChatReceipt } from '$reports/lib/projects-sessions/hub-home/hubHome.types';
	import { startColumn } from './hubColumnStart';
	import type { BoardColumnId } from './hubHomeBoardView.types';
	import { boardView } from './hubHomeBoardView';
	import { boardColumnSwipe } from './hubBoardColumnSwipe';
	import { boardNotice, emptyColumn } from './hubHomeBoardText';
	import HubHomeLoginRequest from './HubHomeLoginRequest.svelte';
	import { homeLoginRequests } from './homeLoginRequests';
	import HubHomeBoardStrip from './HubHomeBoardStrip.svelte';
	import HubHomeBoardCards from './HubHomeBoardCards.svelte';
	import HubHomeBoardDetail from './HubHomeBoardDetail.svelte';
	import HubHomeCosChat from './HubHomeCosChat.svelte';
	import HubHomeReminders from './HubHomeReminders.svelte';
	import { askKey, homeCosChat } from './hubHomeChatContext.svelte';
	import type { HomeView, OpenHomeSection, SendHomeChat } from './hubHomeView.types';

	let {
		view,
		open,
		send,
		receipt
	}: {
		view: HomeView;
		open: OpenHomeSection;
		send: SendHomeChat;
		receipt: (id: string) => Promise<HomeChatReceipt>;
	} = $props();
	const chat = homeCosChat();
	const live = $derived(view.computers?.snapshot?.liveOverview);
	const loginRequests = $derived(homeLoginRequests(live, view.now));
	let project = $state('');
	let search = $state('');
	let chosen = $state<BoardColumnId>();
	let opened = $state<string>();
	let opener: HTMLElement | null = null;
	const choose = (next: BoardColumnId) => (chosen = next);
	const swipe = boardColumnSwipe(() => column, choose);
	/** A confirmed answer leaves the board at once, before the next reading drops its question. */
	const asks = $derived(view.openAsks.filter((ask) => !chat?.answers.get(askKey(ask))?.dismissed));
	const board = $derived(boardView(live, asks, { project, search }));
	/** A phone shows one column: the one picked, else Needs you while a question is open. */
	const column = $derived.by(() => {
		if (chosen) return chosen;
		const counts = Object.fromEntries(board.columns.map((entry) => [entry.id, entry.total]));
		return startColumn({
			stored: null,
			storedAt: null,
			counts: counts as Record<BoardColumnId, number>,
			needsYou: counts.needs + loginRequests.length,
			now: view.now
		});
	});
	/** The open panel keeps its question, so an answer's confirmation stays beside it. */
	const everything = $derived(boardView(live, view.openAsks, { project: '', search: '' }));
	const detail = $derived(
		everything.columns.flatMap((entry) => entry.cards).find((card) => card.row.key === opened)
	);
	const notice = $derived(live ? null : boardNotice(view));
	/** A filtered-to project that has no work left shows everything again. */
	$effect(() => {
		if (project && !board.projects.some((entry) => entry.name === project)) project = '';
	});

	function show(key: string, trigger: HTMLElement) {
		opener = trigger;
		opened = key;
	}
	/** When an answered card leaves, restore focus to the Needs you number. */
	function leave() {
		const target = opener;
		opened = undefined;
		opener = null;
		return tick().then(() =>
			target?.isConnected ? target : document.querySelector<HTMLElement>('.hb-stat-needs')
		);
	}
	const close = () => void leave().then((target) => target?.focus());
	/** The question's chat is not modal on a wide screen, so the panel leaves before it opens. */
	const askChief = (itemId: string) =>
		void leave().then((target) => target && chat?.openAsk(target, itemId));
	async function showColumn(id: BoardColumnId) {
		chosen = id;
		await tick();
		document.getElementById(`hb-column-${id}`)?.scrollIntoView({ block: 'nearest' });
	}
</script>

<hx-div class="hb-board" data-harness-component="hub-board">
	<hx-h1 class="hh-sr" id="hh-title">Home board</hx-h1>
	<HubHomeBoardStrip
		view={{ ...view, openAsks: asks }}
		{live}
		{open}
		{showColumn}
		loginRequests={loginRequests.length}
	/>
	<hx-div class="hb-toolbar">
		<hx-div class="hb-chips" role="group" aria-label="Filter by project">
			<hx-button
				type="button"
				class="hb-chip"
				aria-pressed={!project}
				onclick={() => (project = '')}
				>All projects <hx-span class="hb-count">{board.open}</hx-span></hx-button
			>
			{#each board.projects as entry (entry.name)}
				<hx-button
					type="button"
					class="hb-chip"
					aria-pressed={project === entry.name}
					onclick={() => (project = entry.name)}
					>{entry.name} <hx-span class="hb-count">{entry.total}</hx-span></hx-button
				>
			{/each}
		</hx-div>
		<hx-div class="hb-tools">
			<hx-div class="hb-search-landmark" role="search">
				<hx-input
					type="search"
					class="hb-search"
					placeholder="Search tasks"
					aria-label="Search tasks"
					bind:value={search}
				/>
			</hx-div>
			<hx-button
				type="button"
				class="po-action hh-primary hb-new"
				aria-haspopup="dialog"
				onclick={(event) => chat?.open(event.currentTarget)}>New task</hx-button
			>
		</hx-div>
	</hx-div>
	<hx-div class="hb-switch" role="group" aria-label="Show one column">
		{#each board.columns as entry (entry.id)}
			<hx-button
				type="button"
				class="hb-segment"
				aria-pressed={column === entry.id}
				onclick={() => (chosen = entry.id)}
			>
				<hx-strong>{entry.total + (entry.id === 'needs' ? loginRequests.length : 0)}</hx-strong>
				<hx-span>{entry.label}</hx-span>
			</hx-button>
		{/each}
	</hx-div>
	{#if notice}<hx-p class="hb-notice" role="status"
			>{notice.text}
			{#if notice.connect}<hx-a class="po-action" href={notice.connect} data-sveltekit-reload
					>Connect a computer</hx-a
				>{/if}</hx-p
		>{:else if board.partial}<hx-p class="hb-notice" role="status"
			>This Mac sends only tasks in motion: Done covers the last day{board.unlistedOpen
				? `, and ${board.unlistedOpen} more open tasks are not listed`
				: ''}. Update Harness on your Mac to see the whole board.</hx-p
		>{/if}
	<hx-div class="hb-columns" {@attach swipe}>
		{#each board.columns as entry (entry.id)}
			<hx-section
				class="hb-column"
				id={`hb-column-${entry.id}`}
				data-column={entry.id}
				data-selected={column === entry.id}
				aria-label={entry.label}
			>
				<hx-div class="hb-column-head">
					<hx-span class="hb-mark" aria-hidden="true"></hx-span>
					<hx-h2 id={entry.id === 'needs' ? 'hh-needs-title' : undefined}>{entry.label}</hx-h2>
					<hx-span class="hb-count"
						>{entry.total + (entry.id === 'needs' ? loginRequests.length : 0)}{entry.id === 'done'
							? board.partial
								? ' in the last day'
								: ' this week'
							: ''}</hx-span
					>
				</hx-div>
				{#if entry.id === 'needs' && loginRequests.length}
					<hx-ul class="hh-needs-list" aria-label="Login requests">
						{#each loginRequests as login (login.request.id)}<HubHomeLoginRequest {login} />{/each}
					</hx-ul>
				{/if}
				{#if entry.cards.length}
					<HubHomeBoardCards
						cards={entry.cards}
						label={`${entry.label} tasks`}
						now={view.now}
						{show}
					/>
				{:else if entry.id !== 'needs' || !loginRequests.length}
					<hx-p class="hb-empty">{emptyColumn(entry.id, search)}</hx-p>
				{/if}
				{#if entry.total > entry.cards.length}<hx-p class="hb-empty"
						>{entry.total - entry.cards.length} older tasks are not listed</hx-p
					>{/if}
			</hx-section>
		{/each}
	</hx-div>
	{#if view.reminders}<HubHomeReminders
			reminders={view.reminders}
			now={view.now}
			{send}
			{receipt}
		/>{/if}
	{#if view.agents && (view.owner || view.linkedComputers)}<HubHomeCosChat
			agent={view.agents.find((agent) => agent.id === 'cos')}
			now={new Date(view.now).toISOString()}
			asks={view.openAsks}
			{send}
			{receipt}
		/>{/if}
	{#if detail}<HubHomeBoardDetail
			card={detail}
			now={view.now}
			{send}
			{receipt}
			{close}
			{askChief}
		/>{/if}
</hx-div>
