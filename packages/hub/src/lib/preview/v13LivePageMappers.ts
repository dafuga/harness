// Pure LIVE READS v1 (second batch) mappers from LinkedReadsService responses into generated page props.
// Zero sample fallback, zero cloud hub_* URLs, zero raw underscore status tokens.
import { formatLiveStatus } from './v12LiveContract';
import type { LinkedOpenAsks } from './v13LinkedReadsAdapter';
import type {
	LiveAgentsValue,
	LiveChiefMessagesValue,
	LivePlansValue,
	LiveRemindersValue,
	LiveTaskDetailValue
} from './v13LivePageMappers.types';

export type {
	LiveAgentsValue,
	LiveChiefMessagesValue,
	LivePlansValue,
	LiveRemindersValue,
	LiveTaskDetailValue
};

export function mapLiveOpenAsksListProps(value: LinkedOpenAsks) {
	return {
		asks: value.asks.map((a) => ({ ...a, id: a.itemId })),
		total: value.total,
		unreadable: value.unreadable,
		readAt: value.readAt
	};
}

export function mapLiveOpenAskAnswerProps(value: LinkedOpenAsks, itemId: string) {
	const want = itemId.trim();
	const ask = value.asks.find((a) => a.itemId === want) ?? null;
	return { ask, sampleMode: false, unreadable: value.unreadable, readAt: value.readAt };
}

function str(v: string | null | undefined): string {
	return v ?? '';
}

function mapTaskCardSummary(card: NonNullable<LiveTaskDetailValue['task']>['card'], status: string) {
	return {
		id: card.id,
		title: card.title,
		project: str(card.project),
		status,
		currentWork: str(card.now),
		agent: str(card.owner),
		computer: str(card.computer),
		model: str(card.model),
		dueAt: str(card.due),
		pr: str(card.pr),
		startedAt: str(card.updatedAt)
	};
}

function mapLatestNote(
	notes: NonNullable<LiveTaskDetailValue['task']>['notes'],
	fallbackOwner: string
) {
	const latest = notes?.[0];
	if (!latest) return null;
	return { text: latest.text, author: latest.author ?? fallbackOwner, time: str(latest.time) };
}

export function mapLiveTaskDetailProps(value: LiveTaskDetailValue) {
	if (!value.task) {
		return { task: null, title: '', currentWork: '', agent: '', project: '', status: '', startedAt: '', latestNote: null, ask: null, readAt: value.readAt };
	}
	const { card, notes = [], ask = null } = value.task;
	const status = formatLiveStatus(str(card.state));
	const task = mapTaskCardSummary(card, status);
	return {
		task,
		title: task.title,
		currentWork: task.currentWork,
		agent: task.agent,
		project: task.project,
		status,
		startedAt: task.startedAt,
		latestNote: mapLatestNote(notes, task.agent),
		notes,
		ask,
		readAt: value.readAt
	};
}

function chiefRole(m: LiveChiefMessagesValue['messages'][number]): 'user' | 'assistant' {
	if (m.role) return m.role;
	return m.replyTo ? 'assistant' : 'user';
}

function mapChiefMessageItem(m: LiveChiefMessagesValue['messages'][number]) {
	const role = chiefRole(m);
	const timestamp = str(m.time) || str(m.createdAt);
	const deliveryState = m.status ? formatLiveStatus(m.status).toLowerCase() : 'delivered';
	return {
		id: m.id,
		role,
		author: m.author ?? (role === 'assistant' ? 'Chief of Staff' : 'You'),
		text: m.text,
		time: timestamp,
		createdAt: str(m.createdAt) || timestamp,
		replyTo: m.replyTo ?? null,
		deliveryState
	};
}

export function mapLiveChiefMessagesProps(value: LiveChiefMessagesValue) {
	return {
		messages: value.messages.map(mapChiefMessageItem),
		unreadable: value.unreadable,
		readAt: value.readAt
	};
}

export function mapLiveRemindersProps(value: LiveRemindersValue) {
	return {
		reminders: value.reminders.map((r) => ({
			id: r.itemId,
			itemId: r.itemId,
			title: r.title,
			dueAt: r.at ?? r.due ?? '',
			allDay: Boolean(r.allDay),
			group: r.group ?? '',
			project: r.project ?? '',
			repeats: r.repeats ?? null,
			updatedAt: r.updatedAt ?? '',
			status: 'Active'
		})),
		total: value.total,
		unreadable: value.unreadable,
		readAt: value.readAt
	};
}

export function mapLiveAgentsProps(value: LiveAgentsValue) {
	return {
		agents: value.agents.map((a) => ({
			id: a.id,
			name: a.name,
			state: formatLiveStatus(a.state),
			status: formatLiveStatus(a.state),
			task: a.task ?? '',
			machine: a.machine ?? '',
			model: a.model ?? '',
			since: a.since ?? '',
			question: a.question ?? ''
		})),
		total: value.total,
		unreadable: value.unreadable,
		readAt: value.readAt
	};
}

export function mapLivePlansProps(value: LivePlansValue) {
	return {
		plans: value.plans.map((p) => ({
			id: p.id,
			title: p.title,
			project: p.project ?? '',
			status: formatLiveStatus(p.state),
			stage: p.stage ? formatLiveStatus(p.stage) : '',
			planning: Boolean(p.planning),
			totalSteps: p.total ?? p.steps?.length ?? 0,
			doneSteps: p.done ?? 0,
			steps: p.steps ?? [],
			updatedAt: p.updatedAt ?? ''
		})),
		total: value.total,
		unreadable: value.unreadable,
		readAt: value.readAt
	};
}

/** ProjectDetail Owner row: display name if known, "You" for signed-in owner if unknown, otherwise null (omit row). Never raw id. */
export function resolveProjectDetailOwner(input: {
	ownerName?: string | null;
	ownerId?: string | null;
	signedInActorId?: string | null;
}): string | null {
	const name = String(input.ownerName ?? '').trim();
	if (name) return name;
	const ownerId = String(input.ownerId ?? '').trim();
	const actorId = String(input.signedInActorId ?? '').trim();
	if (ownerId && actorId && ownerId === actorId) return 'You';
	return null;
}
