<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	import type {
		HomeAskConfirm,
		HomeChatInput
	} from '$reports/lib/projects-sessions/hub-home/hubHome.types';
	import {
		canShowTaskDone,
		type DuetTaskItem,
		type DuetTaskMessage,
		type DuetTaskScope
	} from '../../built/components/tasks-duet/duetTasks.types';
	import TasksPage from './TasksPage.svelte';
	import { onMount } from 'svelte';
	import HubTasksDuetPage from '../../built/pages/HubTasksDuetPage.svelte';
	import {
		buildAddTaskMessage,
		buildAnswerMessage,
		buildDoneMessage,
		buildReplyMessage,
		buildUndoMessage,
		dispatchTrackerChat,
		findTaskAgent,
		findTaskAsk
	} from './builtTasksDuetActions';
	import { projectTaskBoard } from '../../lib/factories/TasksFactory';
	import type { HubBuiltTasksDuetProps } from './builtTasksDuetView.types';

	let {
		openAsks,
		pastDue,
		schedule,
		agents = null,
		plans = null,
		liveOverview = null,
		boardCards = null,
		replyPairs = null,
		scope,
		now,
		send,
		receipt,
		splitWorkPersonal = true
	}: HubBuiltTasksDuetProps = $props();

	let prototype = $state(false);
	onMount(() => {
		prototype = new URLSearchParams(window.location.search).get('hub') === 'prototype';
	});
	let desktopSplit = $state(true);
	let doneIds = $state<string[]>([]);
	let answeredIds = $state<string[]>([]);
	let localReplies = $state<Record<string, DuetTaskMessage[]>>({});
	let undoBanner = $state<{ taskId: string; title: string } | null>(null);
	const inFlight = new Set<string>();
	let latest = '';
	let statusNotice = $state<string | null>(null);
	let pendingConfirm = $state<{
		task: DuetTaskItem;
		optionNumber: number;
		label: string;
		kind: HomeAskConfirm;
	} | null>(null);

	$effect(() => {
		if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
		const mq = window.matchMedia('(min-width: 900px)');
		const update = () => (desktopSplit = mq.matches);
		update();
		mq.addEventListener('change', update);
		return () => mq.removeEventListener('change', update);
	});

	let duetScope = $derived<DuetTaskScope>(scope === 'work' || scope === 'personal' ? scope : 'all');
	let tasks = $derived(
		projectTaskBoard(
			{ openAsks, pastDue, schedule, agents, plans, liveOverview, boardCards, replyPairs, now },
			{ doneIds, answeredIds, localReplies }
		)
	);

	async function post(message: HomeChatInput, pending: string, done: string) {
		const key = JSON.stringify([message.kind, message.itemId, message.text, message.option]);
		if (inFlight.has(key)) return false;
		inFlight.add(key);
		latest = message.id;
		statusNotice = pending;
		try {
			const outcome = await dispatchTrackerChat({ send, receipt, message, doneLabel: done });
			if (latest === message.id) statusNotice = outcome.notice;
			return outcome.ok;
		} finally {
			inFlight.delete(key);
		}
	}

	async function submitAnswer(
		task: DuetTaskItem,
		optionNumber: number,
		label: string,
		confirmed: boolean
	) {
		const ask = findTaskAsk(openAsks, task.id);
		const msg = buildAnswerMessage({ task, ask, optionNumber, label, confirmed });
		if (await post(msg, 'Sending answer…', `Answer sent · ${label}`)) {
			answeredIds = [...answeredIds, task.id];
		}
	}

	function handleChooseOption(task: DuetTaskItem, optionId: string) {
		const idx = task.options?.findIndex((opt) => opt.id === optionId) ?? -1;
		const chosen = idx >= 0 ? task.options?.[idx] : undefined;
		if (!chosen) return;
		const ask = findTaskAsk(openAsks, task.id);
		if (ask?.confirm) {
			pendingConfirm = { task, optionNumber: idx + 1, label: chosen.label, kind: ask.confirm };
			return;
		}
		void submitAnswer(task, idx + 1, chosen.label, false);
	}

	function confirmPendingChoice() {
		if (!pendingConfirm) return;
		const { task, optionNumber, label } = pendingConfirm;
		pendingConfirm = null;
		void submitAnswer(task, optionNumber, label, true);
	}

	async function handleDone(task: DuetTaskItem) {
		if (!canShowTaskDone(task)) return;
		const msg = buildDoneMessage(
			task,
			findTaskAsk(openAsks, task.id),
			findTaskAgent(agents, task.id)
		);
		if (!(await post(msg, 'Marking done…', `Marked done: ${task.title}`))) return;
		doneIds = [...doneIds, task.id];
		undoBanner = { taskId: task.id, title: task.title };
	}

	async function handleUndo(taskId: string) {
		const msg = buildUndoMessage(taskId, findTaskAgent(agents, taskId));
		if (!(await post(msg, 'Reopening task…', 'Task reopened'))) return;
		doneIds = doneIds.filter((id) => id !== taskId);
		if (undoBanner?.taskId === taskId) undoBanner = null;
	}

	function handleAddTask(text: string) {
		if (!text.trim()) return;
		void post(buildAddTaskMessage(text.trim()), 'Adding task…', 'Task sent to Chief of Staff');
	}

	async function handleReply(task: DuetTaskItem, text: string) {
		const trimmed = text.trim();
		if (!trimmed) return;
		const msg: DuetTaskMessage = {
			id: crypto.randomUUID(),
			sender: 'user',
			author: 'You',
			text: trimmed,
			time: 'now'
		};
		const chat = buildReplyMessage(
			task,
			trimmed,
			findTaskAsk(openAsks, task.id),
			findTaskAgent(agents, task.id)
		);
		if (!(await post(chat, 'Sending reply…', 'Reply sent to Tracker'))) return;
		localReplies = { ...localReplies, [task.id]: [...(localReplies[task.id] ?? []), msg] };
	}
</script>

{#if pendingConfirm}
	<hx-div class="duet-confirm-bar" role="alertdialog" aria-label="Confirm choice">
		<hx-span>
			Confirm {pendingConfirm.kind} action: <hx-strong>{pendingConfirm.label}</hx-strong>?
		</hx-span>
		<hx-div class="duet-confirm-actions">
			<hx-button type="button" class="po-action hh-primary" onclick={confirmPendingChoice}
				>Confirm</hx-button
			>
			<hx-button type="button" class="po-action" onclick={() => (pendingConfirm = null)}
				>Cancel</hx-button
			>
		</hx-div>
	</hx-div>
{/if}
{#if statusNotice}
	<hx-p class="duet-status-notice" role="status">{statusNotice}</hx-p>
{/if}
{#if prototype}
	<TasksPage
		{tasks}
		scope={duetScope}
		{splitWorkPersonal}
		{undoBanner}
		onChooseOption={handleChooseOption}
		onDone={handleDone}
		onUndoDone={handleUndo}
		onReply={handleReply}
	/>
{:else}
	<!-- prettier-ignore -->
	<HubTasksDuetPage {tasks} scope={duetScope} {splitWorkPersonal} {desktopSplit} {undoBanner} onChooseOption={handleChooseOption} onDone={handleDone} onUndoDone={handleUndo} onAddTask={handleAddTask} onReply={handleReply} />
{/if}

<style>
	.duet-confirm-bar {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--hx-space-12);
		padding: var(--hx-space-12) var(--hx-space-16);
		margin-bottom: var(--hx-space-8);
		border-radius: var(--hx-radius-sheet);
		background: var(--hx-color-surface-raised);
		color: var(--hx-color-text);
		font-size: var(--hx-type-size-sm);
	}
	.duet-confirm-actions {
		display: flex;
		gap: var(--hx-space-8);
	}
	.duet-status-notice {
		margin: 0 0 var(--hx-space-8);
		padding: 0 var(--hx-space-4);
		font-size: var(--hx-type-size-xs);
		color: var(--hx-color-text-muted);
	}
</style>
