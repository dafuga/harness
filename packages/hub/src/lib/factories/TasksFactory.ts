import { z } from 'zod';
import type { DuetTaskItem } from '../../built/components/tasks-duet/duetTasks.types';
import { builtTasksDuetView } from '../../components/projects-sessions/builtTasksDuetView';
import type {
	BuiltTasksDuetInput,
	HubBuiltTasksDuetProps
} from '../../components/projects-sessions/builtTasksDuetView.types';
import type { TaskSelection } from './TasksFactory.types';
export {
	filterTaskBoard,
	projectName,
	projectTaskBoard,
	taskColumn,
	taskColumns
} from './tasksView';

export function openTaskCount(input: BuiltTasksDuetInput) {
	return builtTasksDuetView(input).filter((task) => task.state !== 'done').length;
}

/** A scope change cannot leave a hidden task open. Phones return to the list. */
export function resolveTaskDetail({ tasks, scope, selectedId, desktopSplit }: TaskSelection) {
	const visibleTasks = scope === 'all' ? tasks : tasks.filter((task) => task.scope === scope);
	const match = visibleTasks.findIndex((task) => task.id === selectedId);
	const selectedIndex = match < 0 && desktopSplit && visibleTasks.length ? 0 : match;
	return { visibleTasks, selectedIndex, selectedTask: visibleTasks[selectedIndex] ?? null };
}

const privateTitle = z
	.string()
	.regex(/^[^\r\n\u0085\u2028\u2029]*$/)
	.trim()
	.min(1)
	.max(300);
const privateRow = z.strictObject({
	id: z.string().uuid().toLowerCase(),
	title: privateTitle,
	createdAt: z.string().datetime({ offset: true }),
	done: z.boolean()
});
const privateSnapshot = z.strictObject({
	version: z.literal(1),
	status: z.literal('ready'),
	tasks: z.array(privateRow)
});

function personalCard(row: z.infer<typeof privateRow>): DuetTaskItem {
	return {
		id: 'personal:' + row.id,
		scope: 'personal',
		title: row.title,
		section: row.done ? 'resolved' : 'important',
		state: row.done ? 'done' : 'ready',
		stateLabel: row.done ? 'Done' : 'To do',
		summary: '',
		nextStep: '',
		timeLabel: row.createdAt.slice(0, 10),
		updatedLabel: row.createdAt,
		options: row.done
			? [{ id: 'reopen', label: 'Reopen', explanation: 'Move back to To do' }]
			: undefined
	};
}

function readPersonalBoard(
	snapshot: z.infer<typeof privateSnapshot>,
	input: Record<string, unknown>
) {
	const rows = snapshot.tasks;
	if (new Set(rows.map((row) => row.id)).size !== rows.length) throw Error();
	const target = rows.find((row) => row.id === input.id);
	const ok =
		input.action === 'list' ||
		(input.action === 'create'
			? target?.title === input.title
			: target?.done === (input.action === 'complete'));
	return { cards: rows.map(personalCard), ok };
}

/** One lifetime per Personal selection and device connection. Never merge into shared state. */
export function personalTaskSession(
	scope: TaskSelection['scope'],
	call: HubBuiltTasksDuetProps['personalTasks'],
	publish: (tasks: DuetTaskItem[], notice: string | null) => void
) {
	if (scope !== 'personal' || !call) return null;
	let closed = false;
	let busy = false;
	let cards: DuetTaskItem[] = [];

	async function request(input: Record<string, unknown>) {
		if (closed || busy) return false;
		busy = true;
		try {
			const snapshot = privateSnapshot.parse(await call?.({ version: 1, ...input }));
			if (closed) return false;
			const result = readPersonalBoard(snapshot, input);
			cards = result.cards;
			publish(cards, result.ok ? null : 'The change was not confirmed. Try again.');
			return result.ok;
		} catch {
			cards = [];
			if (!closed) publish(cards, 'Personal tasks are unavailable. Try again.');
			return false;
		} finally {
			busy = false;
		}
	}

	function change(task: DuetTaskItem, action: 'complete' | 'reopen') {
		if (!cards.includes(task) || (task.state === 'done' ? 'reopen' : 'complete') !== action)
			return false;
		return request({ action, id: task.id.slice('personal:'.length) });
	}
	return {
		load: () => request({ action: 'list' }),
		create: personalCreator(
			request,
			() => closed || busy,
			(id) => cards.some((card) => card.id === 'personal:' + id),
			() => publish(cards, 'Enter a single line of up to 300 characters.')
		),
		change,
		onDone: (task: DuetTaskItem) => change(task, 'complete'),
		onChooseOption: (task: DuetTaskItem, id: string) => id === 'reopen' && change(task, 'reopen'),
		close() {
			closed = true;
			cards = [];
		}
	};
}
function personalCreator(
	request: (input: Record<string, unknown>) => Promise<boolean>,
	blocked: () => boolean,
	known: (id: string) => boolean,
	invalid: () => void
) {
	let retry: { id: string; title: string } | undefined;
	return async function create(text: string) {
		if (blocked()) return false;
		const title = privateTitle.safeParse(text);
		if (!title.success) {
			invalid();
			return false;
		}
		if (retry?.title !== title.data) retry = { id: crypto.randomUUID(), title: title.data };
		const ok = await request({ action: 'create', ...retry });
		if (ok || known(retry.id)) retry = undefined;
		return ok;
	};
}
