<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	import { taskUndoOffer } from '../../lib/factories/taskUndoWindow';
	import type { HomeChatInput as Chat } from '$reports/lib/projects-sessions/hub-home/hubHome.types';
	import * as duet from '../../built/components/tasks-duet/duetTasks.types';
	import TasksPage from './TasksPage.svelte';
	import { MediaQuery, SvelteSet } from 'svelte/reactivity';
	import { onMount, untrack } from 'svelte';
	import HubTasksDuetPage from '../../built/pages/HubTasksDuetPage.svelte';
	import * as actions from './builtTasksDuetActions';
	import { personalTaskSession, projectTaskBoard } from '../../lib/factories/TasksFactory';
	import type { HubBuiltTasksDuetProps, PendingTaskChoice } from './builtTasksDuetView.types';

	let {
		scope,
		send,
		receipt,
		createTask,
		personalTasks,
		layout = 'board',
		splitWorkPersonal = true,
		...sources
	}: HubBuiltTasksDuetProps = $props();
	let legacy = $state(false);
	onMount(() => {
		legacy = new URLSearchParams(window.location.search).get('hub') === 'legacy';
	});
	const desktop = new MediaQuery('(min-width: 900px)', true);
	let doneIds = $state<string[]>([]);
	let answered = $state<string[]>([]);
	const asks = $derived(
		sources.openAsks.filter((a) => answered.includes(actions.choiceSnapshot(a)))
	);
	const answeredIds = $derived(asks.map((a) => a.itemId));
	let localReplies = $state<Record<string, duet.DuetTaskMessage[]>>({});
	let undoBanner = $state.raw<ReturnType<typeof taskUndoOffer> | null>(null);
	$effect(() => undoBanner?.window.expire(() => (undoBanner = null)));
	const inFlight = new SvelteSet<string>();
	let latest = '';
	let statusNotice = $state<string | null>(null);
	let pendingConfirm = $state.raw<PendingTaskChoice | null>(null);
	const allowSwitch = $derived(splitWorkPersonal && scope === 'both');
	let selectedScope = $state<duet.DuetTaskScope>('all');
	const duetScope = $derived(scope === 'both' ? (allowSwitch ? selectedScope : 'all') : scope);
	let privateRows = $state.raw<duet.DuetTaskItem[]>([]);
	const selection = $derived({ scope, allowSwitch, duetScope });
	const personal = $derived(
		personalTaskSession(selection.duetScope, personalTasks, (rows, notice) => {
			privateRows = rows;
			statusNotice = notice;
		})
	);
	$effect.pre(() => {
		const session = personal;
		privateRows = [];
		if (!allowSwitch) selectedScope = 'all';
		void duetScope;
		latest = '';
		statusNotice = null;
		pendingConfirm = null;
		if (session) void untrack(session.load);
		return () => session?.close();
	});
	const shared = $derived(
		projectTaskBoard(
			{ ...sources, scope: duetScope === 'all' ? 'both' : duetScope },
			{ doneIds, answeredIds, localReplies }
		)
	);
	const tasks = $derived(personal ? [...shared, ...privateRows] : shared);
	async function post(message: Chat, pending: string, done: string, task?: duet.DuetTaskItem) {
		if (task ? !actions.canSendTaskChat(task, tasks, duetScope) : duetScope === 'personal') {
			statusNotice = 'Tracker actions are unavailable for this task.';
			return false;
		}
		const key = actions.taskRequestKey(message);
		if (inFlight.has(key)) return false;
		inFlight.add(key);
		latest = message.id;
		statusNotice = pending;
		try {
			const request = { send, receipt, message, doneLabel: done };
			const outcome = await actions.dispatchTrackerChat(request);
			if (latest === message.id) statusNotice = outcome.notice;
			return outcome.ok;
		} finally {
			inFlight.delete(key);
		}
	}
	const taskAsk = (task: duet.DuetTaskItem) => actions.findTaskAsk(sources.openAsks, task.id);
	async function submitAnswer(choice: Omit<PendingTaskChoice, 'kind'>, confirmed: boolean) {
		const { task, label, snapshot } = choice;
		const msg = actions.buildAnswerMessage({ ...choice, ask: taskAsk(task), confirmed });
		if (await post(msg, 'Sending answer…', `Answer sent · ${label}`, task)) {
			answered = [...answered, snapshot];
		}
	}
	function handleChooseOption(task: duet.DuetTaskItem, optionId: string) {
		const idx = task.options?.findIndex((opt) => opt.id === optionId) ?? -1;
		const chosen = idx >= 0 ? task.options?.[idx] : undefined;
		if (!actions.canSendTaskChat(task, tasks, duetScope)) {
			statusNotice = 'Tracker actions are unavailable for this task.';
			return;
		}
		if (!chosen || inFlight.has(task.id) || pendingConfirm) return;
		const ask = taskAsk(task);
		const optionNumber = idx + 1;
		const label = chosen.label;
		const choice = { snapshot: actions.choiceSnapshot(ask), task, optionNumber, label };
		if (!ask?.confirm) return void submitAnswer(choice, false);
		pendingConfirm = { ...choice, kind: ask.confirm };
	}
	function confirmPendingChoice() {
		if (!pendingConfirm) return;
		const choice = pendingConfirm;
		pendingConfirm = null;
		if (actions.choiceSnapshot(taskAsk(choice.task)) !== choice.snapshot) {
			statusNotice = 'This question changed. Review the latest choices.';
			return;
		}
		void submitAnswer(choice, true);
	}
	async function handleDone(task: duet.DuetTaskItem) {
		if (!duet.canShowTaskDone(task)) return;
		const ask = taskAsk(task);
		const snapshot = actions.choiceSnapshot(ask);
		const msg = actions.buildDoneMessage(task, ask);
		if (!msg) {
			statusNotice = 'Open the latest task before marking it done.';
			return;
		}
		if (!(await post(msg, 'Marking done…', `Marked done: ${task.title}`, task))) return;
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
		const msg = actions.buildUndoMessage(taskId, offer.taskVersion, offer.undoOf);
		if (!(await post(msg, 'Reopening task…', 'Task reopened'))) return;
		doneIds = doneIds.filter((id) => id !== taskId);
		if (undoBanner === offer) undoBanner = null;
	}
	async function addWork(text: string, project: string) {
		const msg = actions.buildAddTaskMessage(text, project, duetScope);
		if (msg && sources.liveOverview?.projects.some((p) => p.agent === project))
			return post(msg, 'Adding task…', 'Task added');
		statusNotice = 'Choose a work project and enter a single line of up to 300 characters.';
		return false;
	}
	async function handleAddTask(text: string) {
		const target = duetScope;
		const ok = await actions.createScopedTask(text, target, createTask);
		if (target !== duetScope) return ok;
		statusNotice = ok ? 'Task added' : 'Task creation is unavailable. Your draft is still here.';
		return ok;
	}
	async function handleReply(task: duet.DuetTaskItem, text: string) {
		const trimmed = text.trim();
		if (!trimmed) return;
		const msg = actions.localTaskReply(trimmed);
		const agent = actions.findTaskAgent(sources.agents, task.id);
		const chat = actions.buildReplyMessage(task, trimmed, taskAsk(task), agent);
		if (!(await post(chat, 'Sending reply…', 'Reply sent to Tracker', task))) return false;
		localReplies = { ...localReplies, [task.id]: [...(localReplies[task.id] ?? []), msg] };
		return true;
	}
	const pageProps = $derived({
		tasks,
		scope: duetScope,
		splitWorkPersonal: allowSwitch,
		onScopeChange: (next: duet.DuetTaskScope) => (selectedScope = next),
		undoBanner: duetScope === 'personal' ? null : undoBanner,
		onChooseOption: personal?.onChooseOption ?? handleChooseOption,
		onDone: personal?.onDone ?? handleDone,
		onUndoDone: handleUndo,
		onAddTask: personal?.create ?? (createTask && duetScope !== 'all' ? handleAddTask : undefined),
		onReply: personal ? undefined : handleReply
	});
</script>

{#if pendingConfirm}
	<dialog
		class="duet-confirm-bar"
		use:actions.presentChoice
		oncancel={() => (pendingConfirm = null)}
		aria-label="Confirm choice"
	>
		<hx-span>
			Confirm {pendingConfirm.kind} action: <hx-strong>{pendingConfirm.label}</hx-strong>?
		</hx-span>
		<hx-div class="duet-confirm-actions">
			<hx-button type="button" class="po-action" onclick={() => (pendingConfirm = null)}
				>Cancel</hx-button
			>
			<hx-button type="button" class="po-action hh-primary" onclick={confirmPendingChoice}
				>Confirm</hx-button
			>
		</hx-div>
	</dialog>
{/if}
{#if statusNotice}
	<hx-p class="duet-status-notice" role="status">{statusNotice}</hx-p>
{/if}
{#key personal ?? scope + splitWorkPersonal}
	{#if legacy}
		<HubTasksDuetPage {...pageProps} desktopSplit={desktop.current} />
	{:else}
		<TasksPage {...pageProps} {addWork} busy={inFlight} {layout} />
	{/if}
{/key}
