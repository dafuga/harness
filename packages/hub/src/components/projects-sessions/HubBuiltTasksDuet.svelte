<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	import type {
		HomeAgent,
		HomeOpenAsk,
		HomePastDue,
		HomeRun,
		SendHomeChat
	} from '$reports/lib/projects-sessions/hub-home/hubHome.types';
	import type { HubScope } from '$reports/lib/projects-sessions/hub-home/hubScope.types';
	import {
		canShowTaskDone,
		type DuetTaskItem,
		type DuetTaskScope
	} from '../../built/components/tasks-duet/duetTasks.types';
	import HubTasksDuetPage from '../../built/pages/HubTasksDuetPage.svelte';
	import { builtTasksDuetView, type TaskModelSourceCard } from './builtTasksDuetView';

	let {
		openAsks,
		pastDue,
		schedule,
		agents = null,
		boardCards = null,
		scope,
		now,
		send,
		splitWorkPersonal = true
	}: {
		openAsks: HomeOpenAsk[];
		pastDue: HomePastDue[];
		schedule: HomeRun[] | null;
		agents?: HomeAgent[] | null;
		boardCards?: TaskModelSourceCard[] | null;
		scope: HubScope;
		now: number;
		send: SendHomeChat;
		splitWorkPersonal?: boolean;
	} = $props();

	let desktopSplit = $state(true);
	let doneIds = $state<string[]>([]);
	let undoBanner = $state<{ taskId: string; title: string } | null>(null);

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
		builtTasksDuetView({ openAsks, pastDue, schedule, agents, boardCards, now }).filter(
			(item) => !doneIds.includes(item.id)
		)
	);

	function sendMessage(text: string) {
		void send(text, { target: 'chief' });
	}

	function handleChooseOption(task: DuetTaskItem, optionId: string) {
		const chosen = task.options?.find((opt) => opt.id === optionId);
		if (!chosen) return;
		sendMessage(`Answer ${task.id}: ${chosen.label}`);
	}

	function handleDone(task: DuetTaskItem) {
		if (!canShowTaskDone(task)) return;
		doneIds = [...doneIds, task.id];
		undoBanner = { taskId: task.id, title: task.title };
		sendMessage(`Mark task ${task.id} done: ${task.title}`);
	}

	function handleUndo(taskId: string) {
		doneIds = doneIds.filter((id) => id !== taskId);
		undoBanner = null;
		sendMessage(`Reopen task ${taskId}`);
	}

	function handleAddTask(text: string) {
		sendMessage(`Add task: ${text}`);
	}

	function handleReply(task: DuetTaskItem, text: string) {
		sendMessage(`Reply to task ${task.id}: ${text}`);
	}
</script>

<HubTasksDuetPage
	{tasks}
	scope={duetScope}
	{splitWorkPersonal}
	{desktopSplit}
	{undoBanner}
	onChooseOption={handleChooseOption}
	onDone={handleDone}
	onUndoDone={handleUndo}
	onAddTask={handleAddTask}
	onReply={handleReply}
/>
