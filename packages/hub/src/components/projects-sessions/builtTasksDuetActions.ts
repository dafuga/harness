import { homeChatInput } from '$reports/lib/projects-sessions/hub-home/homeChatInput';
import type {
	HomeAgent,
	HomeChatInput,
	HomeChatReceipt,
	HomeOpenAsk,
	SendHomeChat
} from '$reports/lib/projects-sessions/hub-home/hubHome.types';
import type { HubBuiltTasksDuetProps } from './builtTasksDuetView.types';
import { trackerPrivateName } from '../../../../../src/utils/projects-sessions/trackerUnattendedHold';
import type {
	DuetTaskMessage,
	DuetTaskItem,
	DuetTaskScope
} from '../../built/components/tasks-duet/duetTasks.types';

export async function createScopedTask(
	text: string,
	scope: DuetTaskScope,
	create: HubBuiltTasksDuetProps['createTask']
) {
	if (!create || !text.trim() || (scope !== 'work' && scope !== 'personal')) return false;
	try {
		return await create({ text: text.trim(), scope });
	} catch {
		return false;
	}
}

// Tracker chat cannot carry a personal scope grant.
export function canSendTaskChat(task: DuetTaskItem, tasks: DuetTaskItem[], scope: DuetTaskScope) {
	return task.scope === 'work' && (scope === 'work' || scope === 'all') && tasks.includes(task);
}

export function findTaskAsk(
	openAsks: ReadonlyArray<HomeOpenAsk>,
	itemId: string
): HomeOpenAsk | undefined {
	return openAsks.find(
		(ask) =>
			ask.itemId === itemId &&
			!trackerPrivateName(ask.agentId) &&
			!trackerPrivateName(ask.agentName)
	);
}

export function findTaskAgent(
	agents: ReadonlyArray<HomeAgent> | null | undefined,
	itemId: string
): HomeAgent | undefined {
	return (agents ?? []).find(
		(agent) =>
			!trackerPrivateName(agent.id) &&
			(agent.itemId === itemId || agent.tasks.some((t) => t.itemId === itemId))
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

export function buildAddTaskMessage(text: string, project: string, scope: DuetTaskScope) {
	if (scope !== 'work' || /[\r\n]/.test(text)) return null;
	const input: HomeChatInput = {
		id: crypto.randomUUID(),
		agentId: 'cos',
		itemId: 'new:work',
		kind: 'task-create',
		question: null,
		project,
		text: text.trim()
	};
	const parsed = homeChatInput.safeParse(input);
	return parsed.success && parsed.data.text === input.text ? input : null;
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

export function localTaskReply(text: string): DuetTaskMessage {
	return { id: crypto.randomUUID(), sender: 'user', author: 'You', text, time: 'now' };
}

export function taskRequestKey(message: HomeChatInput) {
	return message.kind === 'answer' && message.itemId
		? message.itemId
		: JSON.stringify([message.kind, message.itemId, message.project, message.text]);
}
