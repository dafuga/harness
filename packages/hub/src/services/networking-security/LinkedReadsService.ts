// @harness-uid u_rewihhv273
import type { RemoteAccountComputer } from '../../../../remote/src/models/networking-security/RemoteControl.types';
import { homeReadVersion } from '../../../../remote/src/models/networking-security/RemoteValues';
import { RemoteFailure, type RemoteMethod } from '../../../../remote/src/index';
import type {
	LinkedOpenAsks,
	LinkedRead
} from '$reports/lib/projects-sessions/hub-home/homeReads.types';
import type {
	HomeChatInput,
	HomeChatReceipt
} from '$reports/lib/projects-sessions/hub-home/hubHome.types';
import { parseLinkedOpenAsks } from '../../routes/api/hub-home/linkedReadPayload';
import type { BrowserApi } from '../../utils/browserApi';
import { browserDeviceKeys } from '../../utils/networking-security/browserDeviceKeys';
import { BrowserComputerService } from './BrowserComputerService';
import { homeChatReceipt } from './linkedHomeChat';
import { mergeLinkedOpenAsks } from './mergeLinkedOpenAsks';
import type {
	AnsweringComputer,
	ComputerAnswer,
	ComputerAnswers,
	Connect
} from './LinkedReadsService.types';

const hosts = '/api/remote/hosts';
const readMs = 15_000;
const writeMs = 20_000;
const parallel = 6;
/** Why there is no data, most useful first, when no computer had any. */
const reasons = ['update-app', 'update-page', 'tracker-unreadable'] as const;

function within<T>(work: Promise<T>, ms: number): Promise<T> {
	return new Promise((resolve, reject) => {
		const timer = setTimeout(() => reject(new RemoteFailure('deadline')), ms);
		work.then(resolve, reject).finally(() => clearTimeout(timer));
	});
}

const codeOf = (cause: unknown) => (cause instanceof RemoteFailure ? cause.code : null);
/** A Mac app without the request, or one that no longer takes this version of it. */
const unsupported = (cause: unknown) =>
	['unknown-method', 'method-denied'].includes(codeOf(cause) ?? '');
const isNewer = (value: unknown) =>
	Number((value as { version?: unknown } | null)?.version) > homeReadVersion;

/**
 * The live Hub pages' reads: one small request per operation to every online computer linked to
 * the account, over the end-to-end encrypted device connection. The Hub stores nothing of it.
 */
export class LinkedReadsService {
	private readonly open = new Map<string, BrowserComputerService>();
	private readonly answering = new Map<string, AnsweringComputer>();
	private asking: Promise<LinkedRead<LinkedOpenAsks>> | undefined;
	private closed = false;

	constructor(
		private readonly api: BrowserApi,
		private readonly actor: string,
		private readonly create: Connect = (hostId) =>
			new BrowserComputerService(this.api, () => browserDeviceKeys(this.actor, hostId))
	) {}

	/** The questions waiting for an answer. Calls made while one is under way share it. */
	openAsks(): Promise<LinkedRead<LinkedOpenAsks>> {
		this.asking ??= this.readOpenAsks().finally(() => (this.asking = undefined));
		return this.asking;
	}

	/**
	 * Hands an answer or message to one computer that showed its question. Null means it was not
	 * sent. Once a computer may have received it, no other is tried.
	 */
	async send(message: HomeChatInput): Promise<HomeChatReceipt | null> {
		for (const [hostId, { link, asks }] of [...this.answering]) {
			if (!takes(message, asks)) continue;
			try {
				const reply = await within(link.chat(message), writeMs);
				return homeChatReceipt(message.id, reply as Partial<HomeChatReceipt> | null);
			} catch (cause) {
				if (unsupported(cause)) continue;
				if (codeOf(cause) === 'invalid-message') return { id: message.id, status: 'refused' };
				this.drop(hostId, link);
				return { id: message.id, status: 'unconfirmed' };
			}
		}
		return null;
	}

	close(): void {
		this.closed = true;
		for (const link of this.open.values()) link.close();
		this.open.clear();
		this.answering.clear();
	}

	private async readOpenAsks(): Promise<LinkedRead<LinkedOpenAsks>> {
		const result = await this.read('homeOpenAsks', parseLinkedOpenAsks);
		if (result.state !== 'ready') return result;
		const { linked, answers } = result;
		this.answering.clear();
		for (const { hostId, value } of answers) {
			const link = this.open.get(hostId);
			if (link) this.answering.set(hostId, { link, asks: value.asks });
		}
		const value = mergeLinkedOpenAsks(answers.map((answer) => answer.value));
		return { state: 'ready', value, linked, answered: answers.length };
	}

	/** Every ready answer with the number of linked computers, or the one reason there is none. */
	private async read<T>(
		method: RemoteMethod,
		parse: (value: unknown) => T | null
	): Promise<ComputerAnswers<T>> {
		const listed = await this.computers();
		if (!Array.isArray(listed)) return listed;
		if (!listed.length) return { state: 'none-linked' };
		const online = listed.filter((computer) => computer.online).slice(0, parallel);
		const answers = await Promise.all(online.map(({ hostId }) => this.ask(hostId, method, parse)));
		const ready = answers.filter((answer) => answer.kind === 'ready');
		if (ready.length) return { state: 'ready', linked: listed.length, answers: ready };
		const reason = reasons.find((kind) => answers.some((answer) => answer.kind === kind));
		return { state: reason ?? 'no-answer' };
	}

	private async computers() {
		try {
			const query = { linked: '1' };
			return (await this.api.get<{ computers: RemoteAccountComputer[] }>(hosts, query)).computers;
		} catch (error) {
			const disabled = (error as { code?: string }).code === 'remote-disabled';
			return { state: disabled ? 'not-connected' : 'list-unreadable' } as const;
		}
	}

	private async ask<T>(
		hostId: string,
		method: RemoteMethod,
		parse: (value: unknown) => T | null
	): Promise<ComputerAnswer<T>> {
		if (this.closed) return { kind: 'no-answer' };
		const link = this.open.get(hostId) ?? this.create(hostId);
		this.open.set(hostId, link);
		const lost = () => this.drop(hostId, link);
		try {
			const version = { version: homeReadVersion };
			const answer = await within(link.request(hostId, method, version, lost), readMs);
			if (this.closed) return { kind: 'no-answer' };
			if (isNewer(answer)) return { kind: 'update-page' };
			const value = parse(answer);
			return value === null ? { kind: 'tracker-unreadable' } : { kind: 'ready', hostId, value };
		} catch (cause) {
			if (unsupported(cause)) return { kind: 'update-app' };
			lost();
			return { kind: 'no-answer' };
		}
	}

	private drop(hostId: string, link: BrowserComputerService): void {
		link.close();
		if (this.open.get(hostId) === link) this.open.delete(hostId);
		if (this.answering.get(hostId)?.link === link) this.answering.delete(hostId);
	}
}

/** Any Tracker can take a Chief of Staff message; an answer needs the question it was shown for. */
function takes(message: HomeChatInput, asks: AnsweringComputer['asks']): boolean {
	if (message.kind === 'message') return message.agentId === 'cos';
	const shown = asks.some(
		(ask) => ask.itemId === message.itemId && ask.question === message.question
	);
	return message.kind === 'answer' && shown;
}
