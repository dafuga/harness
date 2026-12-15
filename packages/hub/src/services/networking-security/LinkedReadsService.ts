// @harness-uid u_rewihhv273
import type { HomeTaskCard } from '$reports/lib/projects-sessions/hub-home/homeTaskCards.types';
import type { BrowserComputerService } from './BrowserComputerService';
import type {
	HomeReadStamp,
	HomeTasksPage,
	LinkedOpenAsks,
	LinkedRead
} from '$reports/lib/projects-sessions/hub-home/homeReads.types';
import type {
	HomeChatInput,
	HomeChatReceipt,
	HomeReminder
} from '$reports/lib/projects-sessions/hub-home/hubHome.types';
import type { Feedback, NextStep } from '../../components/projects-sessions/feedbackDelivery';
import { personalTasks } from '../../lib/preview/tasks-live/personalTasks';
import * as payload from '../../routes/api/hub-home/linkedReadPayload';
import type { BrowserApi } from '../../utils/browserApi';
import { freshestRead } from './freshestRead';
import { failureCode, LinkedComputersService, unsupported, within } from './LinkedComputersService';
import { homeChatReceipt } from './linkedHomeChat';
import { mergeLinkedOpenAsks } from './mergeLinkedOpenAsks';
import type { Connect, LinkedRequest } from './LinkedReadsService.types';

const writeMs = 20_000;

/** Any Tracker can take a Chief of Staff message; the rest needs what it was shown for. */
function wasShown(
	{ kind, agentId, itemId, question, armed }: HomeChatInput,
	seen: { asks?: LinkedOpenAsks['asks']; reminders?: HomeReminder[] }
): boolean {
	if (kind === 'message') return agentId === 'cos';
	if (kind === 'answer')
		return !!seen.asks?.some((ask) => ask.itemId === itemId && ask.question === question);
	return !!armed && !!seen.reminders?.some((row) => row.itemId === itemId && row.at === armed);
}

/**
 * The live Hub pages' reads: one small request per operation to every online computer linked to
 * the account, over the end-to-end encrypted device connection. The Hub stores nothing of it.
 */
export class LinkedReadsService {
	private pictureSources = new WeakMap<
		HomeTaskCard,
		{
			host: string;
			link: BrowserComputerService;
			item: string;
			ids: string[];
		}
	>();
	private pictureGeneration = 0;
	private readonly computers: LinkedComputersService;
	private readonly underWay = new Map<string, Promise<unknown>>();
	/** What each computer showed last, which is all that may be answered there. */
	private asks = new Map<string, LinkedOpenAsks['asks']>();
	private reminded = new Map<string, HomeReminder[]>();

	constructor(api: BrowserApi, actor: string, create?: Connect) {
		this.computers = new LinkedComputersService(api, actor, create);
	}

	/** The questions waiting for an answer. Calls made while one is under way share it. */
	openAsks(): Promise<LinkedRead<LinkedOpenAsks>> {
		return this.shared('asks', async () => {
			const result = await this.computers.read({
				method: 'homeOpenAsks',
				parse: payload.parseLinkedOpenAsks
			});
			if (result.state !== 'ready') return result;
			const { linked, answers } = result;
			this.asks = new Map(answers.map(({ hostId, value }) => [hostId, value.asks]));
			const value = mergeLinkedOpenAsks(answers.map((answer) => answer.value));
			return { state: 'ready', value, linked, answered: answers.length };
		});
	}

	/** The first 20 cards of each column with its true total, or the part of one column named. */
	tasksBoard(page?: HomeTasksPage) {
		const key = page ? JSON.stringify(page) + this.pictureGeneration : 'refresh';
		return this.shared('board:' + key, async () => {
			if (!page) {
				this.clearTaskPictures();
			}
			const version = this.pictureGeneration;
			const read = await this.computers.read({
				method: 'homeTasksBoard',
				parse: payload.parseWorkBoard,
				fields: page
			});
			if (read.state !== 'ready') {
				if (version === this.pictureGeneration) this.clearTaskPictures();
				return read;
			}
			const { answers, linked } = read;
			const value = freshestRead(answers.map((entry) => entry.value));
			const chosen = answers.filter((entry) => entry.value === value);
			if (version === this.pictureGeneration && chosen.length === 1) {
				const { hostId, link } = chosen[0];
				this.bindPictures(
					value.columns.flatMap((part) => part.cards),
					hostId,
					link
				);
			}
			return { state: 'ready', value, linked, answered: answers.length };
		});
	}

	private bindPictures(cards: HomeTaskCard[], host: string, link: BrowserComputerService) {
		if (new Set(cards.map((card) => card.row.itemId)).size !== cards.length) return;
		for (const card of cards) {
			const ids = card.pictureIds;
			if (card.held || !ids?.length || new Set(ids).size !== ids.length) continue;
			this.pictureSources.set(card, { host, link, item: card.row.itemId, ids: [...ids] });
		}
	}

	async readTaskPicture(card: HomeTaskCard, key: string): Promise<unknown> {
		const source = this.pictureSources.get(card);
		if (!source || !source.ids.includes(key)) return null;
		const current = () =>
			!card.held &&
			card.row.itemId === source.item &&
			this.pictureSources.get(card) === source &&
			this.computers
				.connected()
				.some(([host, link]) => host === source.host && link === source.link);
		if (!current()) return null;
		const document = await within(source.link.readDocument(source.item, key), 15_000);
		return current() ? document : null;
	}

	/** One task; `task` is null when there is none the Hub may show. */
	taskDetail(itemId: string) {
		const fields = { itemId };
		return this.freshest({ method: 'homeTaskDetail', parse: payload.parseWorkDetail, fields });
	}

	/** A visit to the Personal board uses the same approved links without sharing Work reads. */
	personalTasks() {
		return personalTasks(this.computers);
	}

	/** The last messages with Chief of Staff, with receipts and replies. */
	chiefMessages() {
		return this.freshest({ method: 'homeChiefMessages', parse: payload.parseChiefMessages });
	}

	agents() {
		return this.freshest({ method: 'homeAgents', parse: payload.parseAgents });
	}
	plans() {
		return this.freshest({ method: 'homePlans', parse: payload.parsePlans });
	}

	reminders() {
		return this.freshest(
			{ method: 'homeReminders', parse: payload.parseReminders },
			(hostId, { reminders }, first) => {
				if (first) this.reminded.clear();
				this.reminded.set(hostId, reminders);
			}
		);
	}

	/**
	 * Hands an answer, a reminder tap or a Chief of Staff message to one computer that showed what
	 * it is for. Null means it was not sent. Once a computer may have received it, no other is tried.
	 */
	async send(message: HomeChatInput): Promise<HomeChatReceipt | null> {
		for (const [hostId, link] of this.computers.connected()) {
			const seen = { asks: this.asks.get(hostId), reminders: this.reminded.get(hostId) };
			if (!wasShown(message, seen)) continue;
			try {
				const reply = await within(link.chat(message), writeMs);
				return homeChatReceipt(message.id, reply as Partial<HomeChatReceipt> | null);
			} catch (cause) {
				if (unsupported(cause as Error)) continue;
				if (failureCode(cause as Error) === 'invalid-message')
					return { id: message.id, status: 'refused' };
				this.computers.drop(hostId, link);
				return { id: message.id, status: 'unconfirmed' };
			}
		}
		return null;
	}

	/** Use the session's existing link. Never retry a private submission on another host. */
	async submitFeedback(host: string, input: Feedback | NextStep): Promise<unknown> {
		const match = () => this.computers.connected().find(([id]) => id === host)?.[1];
		if (!match()) await this.tasksBoard();
		const link = match();
		if (!link) throw new Error('Feedback unavailable');
		return within(link.chat({ ...input }), writeMs);
	}

	clearTaskPictures(): void {
		this.pictureGeneration++;
		this.pictureSources = new WeakMap();
	}
	close(): void {
		this.clearTaskPictures();
		this.computers.close();
		this.asks.clear();
		this.reminded.clear();
	}

	private freshest<T extends HomeReadStamp>(
		request: LinkedRequest<T>,
		seen?: (hostId: string, value: T, first: boolean) => void
	): Promise<LinkedRead<T>> {
		return this.shared(request.method + JSON.stringify(request.fields ?? null), async () => {
			const result = await this.computers.read(request);
			if (result.state !== 'ready') return result;
			const { linked, answers } = result;
			answers.forEach(({ hostId, value }, index) => seen?.(hostId, value, index === 0));
			const value = freshestRead(answers.map((answer) => answer.value));
			return { state: 'ready', value, linked, answered: answers.length };
		});
	}

	private shared<T>(key: string, read: () => Promise<LinkedRead<T>>): Promise<LinkedRead<T>> {
		const known = this.underWay.get(key) as Promise<LinkedRead<T>> | undefined;
		if (known) return known;
		const started = read().finally(() => this.underWay.delete(key));
		this.underWay.set(key, started);
		return started;
	}
}
