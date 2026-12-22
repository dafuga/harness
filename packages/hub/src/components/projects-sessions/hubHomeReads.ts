// @harness-uid u_evpsejqo7k
import { ChatFactory } from '../../lib/factories/chatFactory';
import type { ChatDelivery, ChatDraft } from '../../lib/factories/chatFactory.types';
import type { HomeChatReceipt } from '$reports/lib/projects-sessions/hub-home/hubHome.types';
import { coalesced } from '$reports/lib/projects-sessions/realtime/coalesced';
import { LinkedHomeService } from '../../services/networking-security/LinkedHomeService';
import type { DesignCanvasData } from '$reports/utils/planning-collaboration/designCanvas.types';
import type { TrackerAttachmentDocument } from '../../../../../src/utils/projects-sessions/trackerAttachment.types';
import { readHome, selectSnapshot, pageApi } from './hubHomeClient';
import type { HubHomeReadOptions, HubHomeReads, LinkedHomeSession } from './hubHomeReads.types';
export type { HubHomeReadOptions, HubHomeReads } from './hubHomeReads.types';

const followMs = 5 * 60_000;
const followEveryMs = 3000;

/** While a message is fresh, its receipt and reply are read every few seconds. */
function freshFollower(closed: () => boolean, read: () => void) {
	let until = 0;
	let timer: ReturnType<typeof setInterval> | undefined;
	function stop() {
		clearInterval(timer);
		timer = undefined;
	}
	function start() {
		until = performance.now() + followMs;
		timer ??= setInterval(() => {
			if (closed() || performance.now() > until) stop();
			else read();
		}, followEveryMs);
	}
	return { start, stop, read };
}

function homeDocumentReader(
	{ api, actor }: HubHomeReadOptions,
	session: () => LinkedHomeSession | undefined,
	closed: () => boolean
): HubHomeReads['readDocument'] {
	return async ({ id, kind }) => {
		const reader = actor();
		const stillReading = () => !closed() && reader === actor();
		if (!reader || closed()) return null;
		if (kind === 'design') {
			const canvas = await api.get<DesignCanvasData>('/api/hub-home/design', { id });
			return stillReading() ? { canvas } : null;
		}
		const current = session();
		const linked = current?.actor === reader ? await current.service.readDocument(id) : null;
		if (!stillReading()) return null;
		const document =
			linked ?? (await api.get<TrackerAttachmentDocument>('/api/hub-home/doc', { id }));
		return stillReading() ? document : null;
	};
}

/** Only browser sessions use scoped HTTP. A linked computer keeps its existing delivery path. */
function chatQueue({ api, actor }: HubHomeReadOptions, closed: () => boolean) {
	const waiting = new Map<string, ChatDraft>();
	const current = () => (closed() ? undefined : actor());
	function accept(sent: ChatDraft, result: ChatDelivery & HomeChatReceipt): HomeChatReceipt {
		const { id } = sent;
		if (current() !== sent.scope.accountId || !result?.scope) return { id, status: 'refused' };
		const next = ChatFactory.receive(sent, result);
		if (next === sent) return { id, status: 'refused' };
		if (next?.state === 'accepted') waiting.set(id, next);
		else waiting.delete(id);
		return { id, status: result.status, messageId: result.messageId };
	}
	async function submit(draft: ChatDraft, mode: 'scoped' | 'receipt'): Promise<HomeChatReceipt> {
		const { id, scope } = draft;
		const refused = { id, status: 'refused' } as const;
		if (current() !== scope.accountId || !api.scopedChat) return refused;
		const sending = mode === 'scoped' ? ChatFactory.send(draft) : null;
		const request = mode === 'scoped' ? sending : ChatFactory.poll(draft);
		if (!request) return refused;
		const sent = sending?.draft ?? draft;
		const result = await api.scopedChat<ChatDelivery & HomeChatReceipt>(mode, request.intent);
		return accept(sent, result);
	}
	return {
		current,
		async send(message: Parameters<HubHomeReads['send']>[0], accountId: string) {
			if (!api.scopedChat || message.kind !== 'message' || message.reviewScreenshot)
				return api.send<HomeChatReceipt>('POST', '/api/hub-home/chat', message);
			const { id, text, agentId, itemId } = message;
			const instanceId = agentId === 'cos' ? 'cos' : message.runId;
			if (!instanceId) return { id, status: 'refused' } as const;
			const scope = { accountId, agentId, itemId, instanceId, target: 'agent' as const };
			return submit({ id, text, scope, state: 'editing' }, 'scoped');
		},
		async receipt(id: string) {
			const draft = waiting.get(id);
			return draft
				? submit(draft, 'receipt')
				: api.get<HomeChatReceipt>('/api/hub-home/chat', { id });
		}
	};
}

function notifyFollower(
	message: { kind: string },
	status: string,
	follower: ReturnType<typeof freshFollower>
) {
	if (message.kind !== 'note' && (status === 'sent' || status === 'queued')) follower.start();
	if (message.kind === 'answer') follower.read();
}

function homeSender(
	queue: ReturnType<typeof chatQueue>,
	session: () => LinkedHomeSession | undefined,
	follower: ReturnType<typeof freshFollower>
): HubHomeReads['send'] {
	const { current } = queue;
	return async (message) => {
		const reader = current();
		const refused = { id: message.id, status: 'refused' } as const;
		if (!reader) return refused;
		const linked = session();
		const sent = linked?.actor === reader ? await linked.service.chat(message) : null;
		const canQueue = reader === current() && !message.taskVersion && message.kind !== 'task-create';
		const receipt = sent ?? (canQueue ? await queue.send(message, reader) : refused);
		notifyFollower(message, receipt.status, follower);
		return receipt;
	};
}

/**
 * What a change notice reads again: the published Home and the linked computers. Each has one
 * flight at a time, so a burst of notices cannot discard every answer before it lands.
 */
export function hubHomeReads(options: HubHomeReadOptions): HubHomeReads {
	const { api, actor } = options;
	let linkedHome: LinkedHomeSession | undefined;
	let closed = false;
	let fields: string[] | undefined;
	const stored = coalesced(async () => {
		const reader = actor();
		if (!reader || closed) return;
		const answer = await readHome(api, options.page);
		const result =
			answer.actorId && reader !== answer.actorId ? { granted: false, snapshot: null } : answer;
		if (!closed && reader === actor()) {
			fields = result.granted ? answer.fields : undefined;
			options.home(result);
		}
	});
	const scoped = options.page ? { ...options, api: pageApi(options.page) } : options;
	const linkedApi: HubHomeReadOptions['api'] = options.page
		? {
				...api,
				get: (path, query) =>
					path === '/api/remote/hosts' ? scoped.api.get(path, query) : api.get(path, query)
			}
		: api;
	const linked = coalesced(async () => {
		const reader = actor();
		if (!reader || closed) return;
		if (options.page && !fields?.length) {
			options.linked({ linked: 0, answered: 0, unlisted: true, snapshot: null });
			return;
		}
		if (linkedHome?.actor !== reader) {
			linkedHome?.service.close();
			linkedHome = { actor: reader, service: new LinkedHomeService(linkedApi, reader) };
		}
		const result = await linkedHome.service.read();
		if (!closed && reader === actor()) {
			if (options.page)
				options.linked({
					...result,
					snapshot: result.snapshot && fields ? selectSnapshot(result.snapshot, fields) : null
				});
			else options.linked(result);
		}
	});
	const queue = chatQueue(scoped, () => closed);
	const follower = freshFollower(() => closed, options.refresh);
	return {
		async read() {
			if (options.page) {
				await stored();
				if (!closed) await linked();
			} else await Promise.all([stored(), linked()]);
		},
		receipt: queue.receipt,
		async personalTasks(input) {
			const session = linkedHome;
			const unavailable = { version: 1, status: 'unavailable' };
			const current = () => !closed && session === linkedHome && session?.actor === actor();
			if (!session || !current()) return unavailable;
			const result = await session.service.personalTasks(input);
			return current() ? result : unavailable;
		},
		send: homeSender(queue, () => linkedHome, follower),
		readDocument: homeDocumentReader(
			scoped,
			() => linkedHome,
			() => closed
		),
		computers: linked,
		close() {
			closed = true;
			follower.stop();
			linkedHome?.service.close();
			linkedHome = undefined;
		}
	};
}
