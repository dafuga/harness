import type {
	Checked,
	HomeAgentsRead,
	HomePlansRead,
	HomeReadStamp,
	HomeRemindersRead,
	LinkedRead
} from '$reports/lib/projects-sessions/hub-home/homeReads.types';
import type { LinkedReadsService } from '../../../services/networking-security/LinkedReadsService';

export type ListClient = Pick<LinkedReadsService, 'agents' | 'plans' | 'reminders'>;
type Failure = Exclude<LinkedRead<never>, { state: 'ready' }>['state'];
type ListRead = Checked<Pick<HomeReadStamp, 'readAt'> & { total: number }>;

export interface ListSnapshot<Props> {
	props: Props;
	total: number;
	readAt: string;
	unreadable: number;
	linked: number;
	answered: number;
	partial: boolean;
}

export type ListResult<Props> =
	| { state: 'ready' | 'partial'; data: ListSnapshot<Props>; stale: false }
	| { state: Failure; data: null; stale: false }
	| { state: Failure; data: ListSnapshot<Props>; stale: true; notice: string };

function agentProps({ agents }: HomeAgentsRead) {
	return {
		agents: agents.map(({ id, name, state, task, tasks, machine }) => {
			const active = state === 'working' || state === 'needs-you';
			const currentTask = active ? task || tasks[0]?.title || '' : '';
			return { id, name, state, currentTask, machine };
		})
	};
}

function planProps({ plans }: HomePlansRead) {
	return {
		plans: plans.map(({ id, title, project, state, steps, done, total }) => ({
			id,
			title,
			project,
			state,
			steps: steps.map(({ id, title, done }) => ({ id, title, done })),
			stepsDone: done,
			stepsTotal: total
		}))
	};
}

function reminderProps({ reminders }: HomeRemindersRead) {
	return {
		liveReminders: reminders.map(({ itemId, title, due, at }) => ({
			id: itemId,
			title,
			dueAt: due || at,
			receiptState: 'idle' as const
		}))
	};
}

function failed<Props>(state: Failure, last: ListSnapshot<Props> | null): ListResult<Props> {
	if (
		last &&
		(state === 'no-answer' || state === 'list-unreadable' || state === 'tracker-unreadable')
	) {
		return {
			state,
			stale: true,
			data: structuredClone(last),
			notice: 'Could not refresh. Showing the last successful read.'
		};
	}
	return { state, data: null, stale: false };
}

/** One per signed-in session. The caller owns the connection and calls forget on sign-out. */
export function createLiveLists(client: ListClient) {
	let closed = false;
	let tail = Promise.resolve();
	const clear: Array<() => void> = [];
	const reset = () => clear.forEach((discard) => discard());

	function reader<T extends ListRead, Props>(
		read: () => Promise<LinkedRead<T>>,
		project: (value: T) => Props
	) {
		let last: ListSnapshot<Props> | null = null;
		clear.push(() => (last = null));

		async function refresh(): Promise<ListResult<Props>> {
			if (closed) return failed('not-connected', null);
			let result: LinkedRead<T>;
			try {
				result = await read();
			} catch {
				result = { state: 'no-answer' };
			}
			if (closed) return failed('not-connected', null);
			if (result.state !== 'ready') {
				const failure = failed(result.state, last);
				if (result.state === 'none-linked' || result.state === 'not-connected') reset();
				else if (!failure.stale) last = null;
				return failure;
			}
			const { value, linked, answered } = result;
			const { readAt, total, unreadable } = value;
			const partial = answered < linked || unreadable > 0;
			const data = { props: project(value), readAt, total, unreadable, linked, answered, partial };
			last = structuredClone(data);
			return { state: partial ? 'partial' : 'ready', data, stale: false };
		}

		return () => {
			const next = tail.then(refresh);
			tail = next.then(
				() => undefined,
				() => undefined
			);
			return next;
		};
	}

	return {
		agents: reader(() => client.agents(), agentProps),
		plans: reader(() => client.plans(), planProps),
		reminders: reader(() => client.reminders(), reminderProps),
		forget() {
			closed = true;
			reset();
		}
	};
}
