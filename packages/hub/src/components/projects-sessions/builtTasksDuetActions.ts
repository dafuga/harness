import type {
	HomeAgent,
	HomeChatInput,
	HomeChatReceipt,
	HomeOpenAsk,
	SendHomeChat
} from '$reports/lib/projects-sessions/hub-home/hubHome.types';
import type { DuetTaskItem } from '../../built/components/tasks-duet/duetTasks.types';

export function findTaskAsk(
	openAsks: ReadonlyArray<HomeOpenAsk>,
	itemId: string
): HomeOpenAsk | undefined {
	return openAsks.find((ask) => ask.itemId === itemId);
}

export function findTaskAgent(
	agents: ReadonlyArray<HomeAgent> | null | undefined,
	itemId: string
): HomeAgent | undefined {
	return (agents ?? []).find(
		(agent) => agent.itemId === itemId || agent.tasks.some((t) => t.itemId === itemId)
	);
}

export function buildAnswerMessage(input: {
	task: DuetTaskItem;
	ask?: HomeOpenAsk;
	optionNumber: number;
	label: string;
	confirmed: boolean;
}): HomeChatInput {
	return {
		id: crypto.randomUUID(),
		agentId: input.ask?.agentId ?? 'cos',
		itemId: input.task.id,
		kind: 'answer',
		question: input.ask?.question ?? input.task.summary,
		text: input.label,
		option: input.optionNumber,
		...(input.confirmed ? { confirmed: true as const } : {})
	};
}

export function buildDoneMessage(task: DuetTaskItem, ask?: HomeOpenAsk): HomeChatInput | null {
	if (ask) {
		if (ask.options.length || ask.confirm || task.id !== ask.itemId) return null;
		return {
			id: crypto.randomUUID(),
			agentId: ask.agentId,
			itemId: ask.itemId,
			kind: 'answer',
			question: ask.question,
			text: 'Done'
		};
	}
	if (!task.taskVersion || !task.canDone || task.state !== 'ready') return null;
	return {
		id: crypto.randomUUID(),
		agentId: 'cos',
		itemId: task.id,
		kind: 'task-done',
		taskVersion: task.taskVersion,
		question: null,
		text: 'Done'
	};
}

export function buildUndoMessage(
	taskId: string,
	taskVersion: string,
	undoOf: string
): HomeChatInput {
	return {
		id: crypto.randomUUID(),
		agentId: 'cos',
		itemId: taskId,
		kind: 'task-reopen',
		taskVersion,
		undoOf,
		question: null,
		text: 'Reopen'
	};
}

export function buildAddTaskMessage(text: string): HomeChatInput {
	return {
		id: crypto.randomUUID(),
		agentId: 'cos',
		itemId: 'cos',
		kind: 'message',
		question: null,
		text: `Add task: ${text}`
	};
}

export function buildReplyMessage(
	task: DuetTaskItem,
	text: string,
	ask?: HomeOpenAsk,
	agent?: HomeAgent
): HomeChatInput {
	if (ask) {
		return {
			id: crypto.randomUUID(),
			agentId: ask.agentId,
			itemId: ask.itemId,
			kind: 'answer',
			question: ask.question,
			text
		};
	}
	if (agent?.runId) {
		return {
			id: crypto.randomUUID(),
			agentId: agent.id,
			itemId: task.id,
			kind: 'message',
			runId: agent.runId,
			question: null,
			text
		};
	}
	return {
		id: crypto.randomUUID(),
		agentId: agent?.id ?? 'cos',
		itemId: task.id,
		kind: 'note',
		question: null,
		text
	};
}

export async function dispatchTrackerChat(input: {
	send: SendHomeChat;
	receipt?: (id: string) => Promise<HomeChatReceipt>;
	message: HomeChatInput;
	doneLabel: string;
}): Promise<{ ok: boolean; notice: string }> {
	try {
		let result = await input.send(input.message);
		for (let attempt = 0; attempt < 10 && result.status === 'queued' && input.receipt; attempt++) {
			if (result.id !== input.message.id) break;
			await new Promise((r) => setTimeout(r, 1500));
			result = await input.receipt(result.id).catch(() => result);
		}
		if (result.id !== input.message.id || result.status === 'unconfirmed')
			return { ok: false, notice: 'Tracker did not confirm this change.' };
		if (result.status === 'sent') return { ok: true, notice: input.doneLabel };
		if (result.status === 'queued') return { ok: false, notice: 'Queued for Tracker' };
		return { ok: false, notice: 'Tracker did not accept the request.' };
	} catch {
		return { ok: false, notice: 'Could not reach Tracker. Try again.' };
	}
}

export function choiceSnapshot(ask?: HomeOpenAsk) {
	return JSON.stringify(ask ?? null);
}

export function presentChoice(node: HTMLDialogElement) {
	const contain = (event: KeyboardEvent) => {
		if (event.key === 'Escape') event.stopPropagation();
	};
	node.addEventListener('keydown', contain);
	node.showModal();
	return {
		destroy() {
			node.removeEventListener('keydown', contain);
			node.close();
		}
	};
}
