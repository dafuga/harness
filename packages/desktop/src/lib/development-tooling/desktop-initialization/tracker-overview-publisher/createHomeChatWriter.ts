// @harness-uid u_q6kheadco5
import { z } from 'zod';
import {
	buildHomeSnapshot,
	noProviders
} from '$reports/lib/projects-sessions/hub-home/homeTrackerProjection';
import { homeChatInput } from '$reports/lib/projects-sessions/hub-home/homeChatInput';
import {
	readTrackerItem,
	readTrackerSources
} from '$reports/lib/projects-sessions/project-overview/projectOverviewTracker';
import type { TrackerSources } from '$reports/lib/projects-sessions/project-overview/projectOverviewTracker.types';
import { RemoteFailure } from '../../../../../../remote/src/index';
import type {
	HomeAnswerOrigin,
	HomeChatReceipt,
	HomeChatInput
} from '$reports/lib/projects-sessions/hub-home/homeChat.types';
import { deliverWorkTask } from './homeTrackerMessage';
import { deliverHomeChat } from './homeTrackerChat';

/**
 * Only what the message is checked against. An answer or a reminder tap needs its own item, and a
 * Chief of Staff message needs none; reading every item for those would hold up the Tracker.
 */
async function sourcesFor(
	message: HomeChatInput,
	fetcher: typeof fetch
): Promise<TrackerSources | null> {
	const { kind, agentId, itemId } = message;
	if (kind === 'reminder-create' || (kind === 'message' && agentId === 'cos')) return null;
	if (kind === 'message' || kind === 'note') return readTrackerSources(fetcher, true);
	const item = await readTrackerItem(fetcher, itemId);
	return item && { items: [item], runs: [], machines: [] };
}

/**
 * What this Mac does when a device of the signed-in account answers from Home over the encrypted
 * connection: the message is checked against the Tracker as it is now, then written as Daniel's.
 */
export function createHomeChatWriter(fetcher: typeof fetch = fetch) {
	const create = taskCreator(fetcher);
	const completed = new Map<string, Completion>();
	return async (input: unknown, origin: HomeAnswerOrigin = 'mac') => {
		const message = homeChatInput.safeParse(input);
		if (!message.success) throw new RemoteFailure('invalid-message');
		if (message.data.kind === 'task-create') return create(message.data);
		if (message.data.kind === 'feedback') return saveFeedback(message.data, fetcher);
		const sources = await sourcesFor(message.data, fetcher).catch(() => null);
		if (message.data.taskVersion) {
			return writeTask(message.data, sources?.items[0], completed, fetcher);
		}
		const home = buildHomeSnapshot(sources, noProviders, Date.now());
		return deliverHomeChat(message.data, home, fetcher, origin);
	};
}

/* Share in-flight writes and keep recent receipts for retries on this linked writer. */
function taskCreator(fetcher: typeof fetch) {
	const pending = new Map<string, { key: string; result: Promise<HomeChatReceipt> }>();
	const recent = new Map<string, { key: string; result: Promise<HomeChatReceipt> }>();
	return ({ id, project, text }: HomeChatInput): Promise<HomeChatReceipt> => {
		const key = JSON.stringify([project, text]);
		const prior = pending.get(id) ?? recent.get(id);
		if (prior?.key === key) return prior.result;
		if (prior || !project) return Promise.resolve({ id, status: 'refused' });
		const result = deliverWorkTask(fetcher, id, project, text.trim()).finally(() => {
			pending.delete(id);
			const first = recent.keys().next().value;
			if (first && recent.size >= 50) recent.delete(first);
			recent.set(id, { key, result });
		});
		pending.set(id, { key, result });
		return result;
	};
}

type Item = TrackerSources['items'][number];

type Completion = { id: string; before: string; after: string };

function eligible(item: Item) {
	const blocked = [
		item.sensitive,
		item.deleted,
		item.unknownStatus,
		item.heldForReview,
		item.needs_daniel,
		item.question,
		item.confirm,
		item.recurring,
		item.every,
		item.remindAt,
		item.parkedUntil,
		item.launchRequested,
		item.launchToken,
		item.scheduleHold
	];
	return (
		item.kind === 'task' &&
		/^(daniel|you)$/i.test(item.owner?.trim() ?? '') &&
		!blocked.some(Boolean)
	);
}

function currentTask(item: Item, message: HomeChatInput, last?: Completion) {
	if (!eligible(item)) return false;
	if (!message.undoOf) return item.status === 'open' && item.updated_at === message.taskVersion;
	return (
		item.status === 'done' &&
		last?.id === message.undoOf &&
		last.before === message.taskVersion &&
		last.after === item.updated_at
	);
}

function remember(completed: Map<string, Completion>, key: string, receipt?: Completion) {
	completed.delete(key);
	if (!receipt) return;
	const oldest = completed.keys().next().value;
	if (oldest && completed.size >= 50) completed.delete(oldest);
	completed.set(key, receipt);
}

async function writeTask(
	message: HomeChatInput,
	item: Item | undefined,
	completed: Map<string, Completion>,
	fetcher: typeof fetch
): Promise<HomeChatReceipt> {
	const { id, itemId, taskVersion, undoOf } = message;
	const refused = { id, status: 'refused' as const };
	if (!item || !taskVersion || !currentTask(item, message, completed.get(itemId))) return refused;
	try {
		const verb = undoOf ? 'reopen' : 'done';
		const response = await fetcher('http://127.0.0.1:7701/items/' + itemId + '/' + verb, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			credentials: 'omit',
			redirect: 'error',
			signal: AbortSignal.timeout(4000),
			body: JSON.stringify({ by: 'Daniel via Hub', expected_updated_at: item.updated_at })
		});
		if (!response.ok) {
			await response.body?.cancel();
			return response.status < 500 ? refused : { id, status: 'unconfirmed' };
		}
		const saved = taskReceipt(await response.json(), itemId, undoOf);
		remember(
			completed,
			itemId,
			undoOf ? undefined : { id, before: taskVersion, after: saved.updated_at }
		);
		return { id, status: 'sent' };
	} catch {
		return { id, status: 'unconfirmed' };
	}
}

function taskReceipt(value: unknown, itemId: string, undoOf?: string) {
	return z
		.object({
			id: z.literal(itemId),
			status: z.literal(undoOf ? 'open' : 'done'),
			updated_at: z.string().datetime()
		})
		.parse(value);
}

async function saveFeedback(
	{ id, text }: HomeChatInput,
	fetcher: typeof fetch
): Promise<HomeChatReceipt> {
	try {
		const response = await fetcher('http://127.0.0.1:7701/items', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ title: text, agent: 'harness', owner: 'Hub feedback' })
		});
		if (response.status === 201) {
			const result = z
				.object({
					id: z.string().min(1),
					agent: z.literal('harness'),
					title: z.string(),
					notes_log: z.array(z.object({ text: z.string() })).optional()
				})
				.refine(
					(task) =>
						task.title === text ||
						task.notes_log?.some((entry) => entry.text === 'Original title: ' + text)
				)
				.safeParse(await response.json());
			if (result.success) return { id, status: 'sent', messageId: result.data.id };
		}
		return {
			id,
			status: response.status >= 400 && response.status < 500 ? 'refused' : 'unconfirmed'
		};
	} catch {
		return { id, status: 'unconfirmed' };
	}
}
