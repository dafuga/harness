import { ticket, submit, type Action, type Result, type Permit } from './personalCompletion';
import type { HomeTaskCard } from '$reports/lib/projects-sessions/hub-home/homeTaskCards.types';
import type { HomeTasksPage } from '$reports/lib/projects-sessions/hub-home/homeReads.types';
import { homeReadVersion } from '../../../../../remote/src/models/networking-security/RemoteValues';
import { parseTasksBoard, parseTaskDetail } from '../../../routes/api/hub-home/linkedReadPayload';
import { freshestRead } from '../../../services/networking-security/freshestRead';
import {
	within,
	type LinkedComputersService
} from '../../../services/networking-security/LinkedComputersService';
import type { BrowserComputerService } from '../../../services/networking-security/BrowserComputerService';
import { emptyBoard, failed } from './taskViews';
import { createTasksLive, type TasksClient, type StatusResolver } from './index';

type PictureCard = HomeTaskCard & { pictureIds?: string[] };
const empty = { state: 'no-answer' as const };
const invalid = { state: 'tracker-unreadable' as const };

type Computers = Pick<LinkedComputersService, 'read' | 'connected' | 'drop'>;

/** A fresh reader per visit. No Work requests, answers, shared in-flight reads or persisted cards. */
export function personalTasks(computers: Computers) {
	return new PersonalReader(computers);
}

function invalidDetail(task: NonNullable<ReturnType<typeof parseTaskDetail>>['task'], id: string) {
	return (
		task &&
		(task.ask || task.card.ask || task.card.column === 'needs-you' || task.card.row.itemId !== id)
	);
}
function parsePersonal(raw: unknown) {
	const read = parseTaskDetail(raw);
	return read && { ...read, permit: ticket.safeParse(raw).data?.permit };
}
function actionable(card: PictureCard) {
	return !card.held && card.column !== 'done';
}
class PersonalReader {
	private revision = 0;
	private permits: Partial<Record<Action, Permit>> = {};
	canComplete(id: string) {
		return this.active && this.permits.done?.id === id;
	}
	async complete(id: string, action: Action): Promise<Result> {
		const permission = this.permits[action];
		if (!this.active || permission?.id !== id) return { status: 'refused' };
		delete this.permits[action];
		return submit(
			{ computers: this.computers, active: () => this.active },
			this.permits,
			permission,
			action
		);
	}
	private active = true;
	private sources = new WeakMap<PictureCard, { host: string; link: BrowserComputerService }>();
	constructor(private readonly computers: Computers) {}
	async openAsks() {
		return empty;
	}
	async send() {
		return null;
	}
	close() {
		this.active = false;
		this.permits = {};
		this.sources = new WeakMap();
	}
	async tasksBoard(fields?: HomeTasksPage) {
		if (!this.active) return empty;
		const result = await this.computers.read({
			method: 'personalTasksBoard',
			fields,
			parse: parseTasksBoard
		});
		if (!this.active) return empty;
		if (result.state !== 'ready') return result;
		const { answers, linked } = result;
		const value = freshestRead(answers.map((answer) => answer.value));
		const host = answers.find((answer) => answer.value === value)?.hostId;
		const source = this.computers.connected().find(([id]) => id === host);
		if (!source) return empty;
		const cards = value.columns.flatMap((part) => part.cards);
		if (
			value.columns.some((part) => part.column === 'needs-you') ||
			cards.some((card) => card.ask || card.column === 'needs-you')
		)
			return invalid;
		if (!fields) this.sources = new WeakMap();
		for (const card of cards) this.sources.set(card, { host: source[0], link: source[1] });
		return { state: 'ready' as const, linked, answered: answers.length, value };
	}
	async taskDetail(itemId: string) {
		const revision = ++this.revision;
		delete this.permits.done;
		if (!this.active) return empty;
		const result = await this.computers.read({
			method: 'personalTaskDetail',
			fields: { itemId },
			parse: parsePersonal
		});
		if (!this.active) return empty;
		if (result.state !== 'ready') return result;
		const { answers, linked } = result;
		const value = freshestRead(answers.map((answer) => answer.value));
		const task = value.task;
		if (invalidDetail(task, itemId)) return invalid;
		const host = answers.find((a) => a.value === value)?.hostId;
		if (revision === this.revision && task && actionable(task.card))
			this.authorize(itemId, host, value.permit);
		return { state: 'ready' as const, linked, answered: answers.length, value };
	}
	private authorize(id: string, host?: string, permit?: string) {
		const link = this.computers.connected().find(([key]) => key === host)?.[1];
		if (host && permit && link) this.permits.done = { id, host, link, permit };
	}
	async readTaskPicture(card: PictureCard, key: string) {
		const source = this.sources.get(card);
		if (
			!source ||
			card.held ||
			!card.pictureIds?.includes(key) ||
			!/^faceba5e[a-f0-9]{56}$/.test(key)
		)
			return null;
		const { host, link } = source;
		const current = () =>
			this.active &&
			this.sources.get(card) === source &&
			this.computers.connected().some(([id, open]) => id === host && link === open);
		if (!current()) return null;
		const input = { version: homeReadVersion, itemId: card.row.itemId, picture: key };
		const result = await within(
			link.request(host, 'personalTaskDetail', input, () => this.computers.drop(host, link)),
			15000
		);
		return current() ? result : null;
	}
}

/** Never present an old Personal board or drawer after the browser loses its link. */
function personalView(reader: PersonalReader, resolve: StatusResolver) {
	const session = createTasksLive(reader, resolve);
	return {
		...session,
		canComplete: reader.canComplete.bind(reader),
		complete: reader.complete.bind(reader),
		get board() {
			const board = session.board;
			if (!board?.loadError) return board;
			return failed(board.loadError, { ...emptyBoard(), readAt: null });
		},
		get current() {
			const detail = session.current;
			if (!detail?.loadError) return detail;
			return failed(detail.loadError, {
				props: null,
				notes: [],
				ask: null,
				card: null,
				readAt: null
			});
		}
	};
}

/** Clear both the view and any picture callbacks before handing the page its next session. */
export function taskScopes(
	work: TasksClient,
	personal: () => ReturnType<typeof personalTasks>,
	resolve: StatusResolver
) {
	let live:
		| (ReturnType<typeof createTasksLive> &
				Partial<Pick<PersonalReader, 'canComplete' | 'complete'>>)
		| undefined;
	let reader: ReturnType<typeof personalTasks> | undefined;
	function clearTasks() {
		reader?.close();
		live?.signOut();
		reader = undefined;
		live = undefined;
	}
	function taskSession(scope: 'work' | 'personal') {
		if (live && Boolean(reader) === (scope === 'personal')) return live;
		clearTasks();
		if (scope === 'personal') reader = personal();
		live = reader ? personalView(reader, resolve) : createTasksLive(work, resolve);
		return live;
	}
	return { taskSession, clearTasks };
}
