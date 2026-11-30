// @harness-uid u_evpsejqo7k
import { resolveHomeDecision } from '$reports/lib/projects-sessions/hub-home/homeDirectAgents';
import type {
	HomeChatInput,
	HomeChatReceipt
} from '$reports/lib/projects-sessions/hub-home/hubHome.types';
import { coalesced } from '$reports/lib/projects-sessions/realtime/coalesced';
import { LinkedHomeService } from '../../services/networking-security/LinkedHomeService';
import type { DesignCanvasData } from '$reports/utils/planning-collaboration/designCanvas.types';
import type { TrackerAttachmentDocument } from '../../../../../src/utils/projects-sessions/trackerAttachment.types';
import type { BrowserApi } from '../../utils/browserApi';
import { readHome } from './hubHomeClient';
import type { HubHomeReadOptions, HubHomeReads, LinkedHomeSession } from './hubHomeReads.types';
import type { Reading, Readings } from './hubHomeSource.types';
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

function homeSender(
	{ api, actor }: HubHomeReadOptions,
	session: () => LinkedHomeSession | undefined,
	closed: () => boolean,
	follower: ReturnType<typeof freshFollower>
): HubHomeReads['send'] {
	const current = () => (closed() ? undefined : actor());
	return async (message) => {
		const reader = current();
		const refused = { id: message.id, status: 'refused' } as const;
		if (!reader) return refused;
		const linked = session();
		const sent = linked?.actor === reader ? await linked.service.chat(message) : null;
		const receipt =
			sent ??
			(reader !== current()
				? refused
				: await api.send<HomeChatReceipt>('POST', '/api/hub-home/chat', message));
		if (message.kind !== 'note' && ['sent', 'queued'].includes(receipt.status)) follower.start();
		if (message.kind === 'answer' && receipt.status !== 'refused') follower.read();
		return receipt;
	};
}

async function freshHomeDecision(
	message: HomeChatInput,
	state: Readings,
	isCurrent: () => boolean,
	refresh: () => Promise<void>
) {
	if (!state.cached || (message.kind !== 'answer' && !message.armed)) return message;
	if (!state.fresh) await refresh();
	return state.fresh && isCurrent()
		? resolveHomeDecision(state.cached?.snapshot ?? null, message)
		: null;
}

/** Sends a displayed choice only while its account and reader still match. */
export function guardedHomeSender(
	state: Readings,
	reading: Reading,
	actor: () => string | undefined,
	refresh: () => Promise<void>
): HubHomeReads['send'] {
	return async (message) => {
		const reads = reading.reads;
		const account = state.account;
		const refused = { id: message.id, status: 'refused' } as const;
		if (!reads || actor() !== account) return refused;
		const isCurrent = () => reading.reads === reads && actor() === account;
		const current = await freshHomeDecision(message, state, isCurrent, refresh);
		if (!current || !isCurrent()) return refused;
		const result = await reads.send(current);
		if (message.kind === 'answer' && result.status === 'refused' && isCurrent()) await refresh();
		return result;
	};
}

/** A refused receipt refreshes the same Home reader that requested it. */
export function guardedHomeReceipt(
	api: BrowserApi,
	reading: Reading,
	refresh: () => Promise<void>
) {
	return async (id: string) => {
		const reads = reading.reads;
		const result = await api.get<HomeChatReceipt>('/api/hub-home/chat', { id });
		if (result.status === 'refused' && reads === reading.reads) await refresh();
		return result;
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
	const stored = coalesced(async () => {
		const reader = actor();
		if (!reader || closed) return;
		const answer = await readHome(api);
		const result =
			answer.actorId && reader !== answer.actorId ? { granted: false, snapshot: null } : answer;
		if (!closed && reader === actor()) options.home(result);
	});
	const linked = coalesced(async () => {
		const reader = actor();
		if (!reader || closed) return;
		if (linkedHome?.actor !== reader) {
			linkedHome?.service.close();
			linkedHome = { actor: reader, service: new LinkedHomeService(api, reader) };
		}
		const result = await linkedHome.service.read();
		if (!closed && reader === actor()) options.linked(result);
	});
	const follower = freshFollower(() => closed, options.refresh);
	return {
		async read() {
			await Promise.all([stored(), linked()]);
		},
		send: homeSender(
			options,
			() => linkedHome,
			() => closed,
			follower
		),
		readDocument: homeDocumentReader(
			options,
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
