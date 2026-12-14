import type { LinkedRead } from '$reports/lib/projects-sessions/hub-home/homeReads.types';
import type { LinkedReadsService } from '../../../services/networking-security/LinkedReadsService';

export type HomeClient = Pick<
	LinkedReadsService,
	'openAsks' | 'tasksBoard' | 'agents' | 'reminders'
>;
export type HomeReads = { [K in keyof HomeClient]: Awaited<ReturnType<HomeClient[K]>> };

function complete<T extends { unreadable: number; readAt: string }>(read: LinkedRead<T>) {
	if (read.state !== 'ready' || read.answered !== read.linked || !read.answered) return null;
	if (read.value.unreadable || !Number.isFinite(Date.parse(read.value.readAt))) return null;
	return read.value;
}

function boardTotal(board: HomeReads['tasksBoard'], name: 'progress' | 'blocked') {
	const parts = complete(board)?.columns.filter(({ column }) => column === name);
	return parts?.length === 1 ? parts[0].total : null;
}

function working(read: HomeReads['agents']) {
	const data = complete(read);
	if (!data || data.total !== data.agents.length) return null;
	return data.agents.filter(({ state }) => state === 'working').length;
}

function upcoming(read: HomeReads['reminders']) {
	const data = complete(read);
	if (!data || data.total !== data.reminders.length) return null;
	const times = data.reminders.map(({ at }) => Date.parse(at));
	if (!times.every(Number.isFinite)) return null;
	return times.filter((time) => time > Date.parse(data.readAt)).length;
}

/** The oldest contributing observation, only when every overview figure is known. */
function syncedAt(reads: HomeReads) {
	const times = Object.values(reads).flatMap((read) =>
		read.state === 'ready' ? [read.value.readAt] : []
	);
	return times.sort((a, b) => Date.parse(a) - Date.parse(b))[0] ?? null;
}

/** Only guarded totals cross the page boundary. Row limits affect derived counts only. */
export function mapHomeLive(reads: HomeReads) {
	const counts = {
		activeTasksCount: boardTotal(reads.tasksBoard, 'progress'),
		blockedTasksCount: boardTotal(reads.tasksBoard, 'blocked'),
		needsYouCount: complete(reads.openAsks)?.total ?? null,
		activeAgentsCount: working(reads.agents),
		upcomingRemindersCount: upcoming(reads.reminders)
	};
	const time = Object.values(counts).includes(null) ? null : syncedAt(reads);
	return {
		overview: { ...counts, syncedAt: time },
		quota: null,
		computers: null
	};
}

async function safeRead<T>(read: () => Promise<LinkedRead<T>>): Promise<LinkedRead<T>> {
	try {
		return await read();
	} catch {
		return { state: 'no-answer' };
	}
}

async function readHome(client: HomeClient): Promise<HomeReads> {
	const [openAsks, tasksBoard, agents, reminders] = await Promise.all([
		safeRead(() => client.openAsks()),
		safeRead(() => client.tasksBoard()),
		safeRead(() => client.agents()),
		safeRead(() => client.reminders())
	]);
	return { openAsks, tasksBoard, agents, reminders };
}

export type HomePageData = ReturnType<typeof mapHomeLive>;

/** Borrow the session's client. The wrapper closes that shared client on signout. */
export function createHomeLive(client: HomeClient) {
	let closed = false;
	let pending: Promise<HomePageData | null> | undefined;
	return {
		refresh(): Promise<HomePageData | null> {
			if (closed) return Promise.resolve(null);
			pending ??= readHome(client).then((reads) => {
				pending = undefined;
				return closed ? null : mapHomeLive(reads);
			});
			return pending;
		},
		close() {
			closed = true;
		}
	};
}
