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

export function mapLiveTaskDetailProps(value: LiveTaskDetailValue) {
	if (!value.task) {
		return { task: null, title: '', currentWork: '', agent: '', project: '', status: '', startedAt: '', latestNote: null, ask: null, readAt: value.readAt };
	}
	const { card, notes = [], ask = null } = value.task;
	const latest = notes[0] ?? null;
	const status = formatLiveStatus(card.state ?? '');
	return {
		task: {
			id: card.id,
			title: card.title,
			project: card.project ?? '',
			status,
			currentWork: card.now ?? '',
			agent: card.owner ?? '',
			computer: card.computer ?? '',
			model: card.model ?? '',
			dueAt: card.due ?? '',
			pr: card.pr ?? '',
			startedAt: card.updatedAt ?? ''
		},
		title: card.title,
		currentWork: card.now ?? '',
		agent: card.owner ?? '',
		project: card.project ?? '',
		status,
		startedAt: card.updatedAt ?? '',
		latestNote: latest ? { text: latest.text, author: latest.author ?? card.owner ?? '', time: latest.time ?? '' } : null,
		notes,
		ask,
		readAt: value.readAt
	};
}

export function mapLiveChiefMessagesProps(value: LiveChiefMessagesValue) {
	return {
		messages: value.messages.map((m) => ({
			id: m.id,
			role: m.role ?? (m.replyTo ? 'assistant' : 'user'),
			author: m.author ?? (m.role === 'assistant' || m.replyTo ? 'Chief of Staff' : 'You'),
			text: m.text,
			time: m.time ?? m.createdAt ?? '',
			createdAt: m.createdAt ?? m.time ?? '',
			replyTo: m.replyTo ?? null,
			deliveryState: m.status ? formatLiveStatus(m.status).toLowerCase() : 'delivered'
		})),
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
