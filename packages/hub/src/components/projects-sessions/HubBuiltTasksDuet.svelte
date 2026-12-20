<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	import { taskUndoOffer } from '../../lib/factories/taskUndoWindow';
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
	import { SvelteSet } from 'svelte/reactivity';
	import { onMount } from 'svelte';
	import HubTasksDuetPage from '../../built/pages/HubTasksDuetPage.svelte';
	import {
		choiceSnapshot, presentChoice, buildAddTaskMessage,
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
		layout = 'board',
		splitWorkPersonal = true
	}: HubBuiltTasksDuetProps = $props();
	let legacy = $state(false);
	onMount(() => {
		legacy = new URLSearchParams(window.location.search).get('hub') === 'legacy';
	});
	let desktopSplit = $state(true);
	let doneIds = $state<string[]>([]);
	let answered = $state<string[]>([]);
	const answeredIds = $derived(openAsks.filter(ask=>answered.includes(choiceSnapshot(ask))).map(ask=>ask.itemId));
	let localReplies = $state<Record<string, DuetTaskMessage[]>>({});
	let undoBanner = $state.raw<ReturnType<typeof taskUndoOffer> | null>(null);
	$effect(() => undoBanner?.window.expire(() => (undoBanner = null)));
	const inFlight = new SvelteSet<string>();
	let latest = '';
	let statusNotice = $state<string | null>(null);
	let pendingConfirm = $state<{
		task: DuetTaskItem;
		optionNumber: number;
		label: string;
		snapshot: string; kind: HomeAskConfirm;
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
		const key = message.kind === 'answer' && message.itemId ? message.itemId : JSON.stringify([message.kind, message.itemId, message.text]);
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
		const snapshot = choiceSnapshot(ask);
		const msg = buildAnswerMessage({ task, ask, optionNumber, label, confirmed });
		if (await post(msg, 'Sending answer…', `Answer sent · ${label}`)) {
			answered = [...answered, snapshot];
		}
	}
	function handleChooseOption(task: DuetTaskItem, optionId: string) {
		const idx = task.options?.findIndex((opt) => opt.id === optionId) ?? -1;
		const chosen = idx >= 0 ? task.options?.[idx] : undefined;
		if (!chosen || inFlight.has(task.id) || pendingConfirm) return;
		const ask = findTaskAsk(openAsks, task.id);
		if (ask?.confirm) {
			pendingConfirm = { snapshot: choiceSnapshot(ask), task, optionNumber: idx + 1, label: chosen.label, kind: ask.confirm };
			return;
		}
		void submitAnswer(task, idx + 1, chosen.label, false);
	}
	function confirmPendingChoice() {
		if (!pendingConfirm) return;
		const { task, optionNumber, label, snapshot } = pendingConfirm;
		pendingConfirm = null;
		if (choiceSnapshot(findTaskAsk(openAsks, task.id)) !== snapshot) {
			statusNotice = 'This question changed. Review the latest choices.';
			return;
		}
		void submitAnswer(task, optionNumber, label, true);
	}
	async function handleDone(task: DuetTaskItem) {
		if (!canShowTaskDone(task)) return;
		const ask = findTaskAsk(openAsks, task.id);
		const snapshot = choiceSnapshot(ask);
		const msg = buildDoneMessage(task, ask);
		if (!msg) {
			statusNotice = 'Open the latest task before marking it done.';
			return;
		}
		if (!(await post(msg, 'Marking done…', `Marked done: ${task.title}`))) return;
		if (!msg.taskVersion) {
			answered = [...answered, snapshot];
			return;
		}
		doneIds = [...doneIds, task.id];
		undoBanner = taskUndoOffer(task, msg.taskVersion, msg.id);
	}
	async function handleUndo(taskId: string) {
		const offer = undoBanner;
		if (!offer || offer.taskId !== taskId || !offer.window.active()) return;
		const msg = buildUndoMessage(taskId, offer.taskVersion, offer.undoOf);
		if (!(await post(msg, 'Reopening task…', 'Task reopened'))) return;
		doneIds = doneIds.filter((id) => id !== taskId);
		if (undoBanner === offer) undoBanner = null;
	}
	function handleAddTask(text: string) {
		if (!text.trim()) return;
		return post(buildAddTaskMessage(text.trim()), 'Adding task…', 'Task sent to Chief of Staff');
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
		if (!(await post(chat, 'Sending reply…', 'Reply sent to Tracker'))) return false;
		localReplies = { ...localReplies, [task.id]: [...(localReplies[task.id] ?? []), msg] };
		return true;
	}
</script>

{#if pendingConfirm}
	<dialog class="duet-confirm-bar" use:presentChoice oncancel={() => (pendingConfirm = null)} aria-label="Confirm choice">
		<hx-span>
			Confirm {pendingConfirm.kind} action: <hx-strong>{pendingConfirm.label}</hx-strong>?
		</hx-span>
		<hx-div class="duet-confirm-actions">
			<hx-button type="button" class="po-action" onclick={() => (pendingConfirm = null)}>Cancel</hx-button>
			<hx-button type="button" class="po-action hh-primary" onclick={confirmPendingChoice}>Confirm</hx-button>
		</hx-div>
	</dialog>
{/if}
{#if statusNotice}
	<hx-p class="duet-status-notice" role="status">{statusNotice}</hx-p>
{/if}
{#if !legacy}
	<TasksPage
        busy={inFlight}
		{layout}
		{tasks}
		scope={duetScope}
		{splitWorkPersonal}
		{undoBanner}
		onChooseOption={handleChooseOption}
		onDone={handleDone}
		onUndoDone={handleUndo}
		onAddTask={handleAddTask}
		onReply={handleReply}
	/>
{:else}
	<!-- prettier-ignore -->
	<HubTasksDuetPage {tasks} scope={duetScope} {splitWorkPersonal} {desktopSplit} {undoBanner} onChooseOption={handleChooseOption} onDone={handleDone} onUndoDone={handleUndo} onAddTask={handleAddTask} onReply={handleReply} />
{/if}
