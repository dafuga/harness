import { z } from 'zod';
import type * as Reads from '$reports/lib/projects-sessions/hub-home/homeReads.types';
import { boardCardPayload } from './homeLivePayload';
import {
	agentPayload,
	messagePayload,
	openAskPayload,
	planPayload,
	reminderPayload
} from './homePayload';

const time = z.string().datetime();
const total = z.number().int().min(0).max(100000);
const stamp = { readAt: time, changedAt: time };
const unavailable = z.object({ status: z.literal('unavailable') });
const list = (most: number) => z.array(z.unknown()).max(most);

const openAsksRead = z.object({ readAt: time, total, asks: list(100) });
const taskCard = boardCardPayload.extend({
	column: z.enum(['needs-you', 'blocked', 'progress', 'todo', 'done']),
	kind: z.string().min(1).max(40),
	rest: z.enum(['parked', 'snoozed', 'queued']).optional(),
	ask: openAskPayload.optional(),
	held: z.literal(true).optional(),
	unknownStatus: z.literal(true).optional()
});
const boardRead = z.object({
	...stamp,
	columns: z
		.array(
			z.object({
				column: taskCard.shape.column,
				cards: list(50),
				offset: total,
				total
			})
		)
		.max(5)
});
const agentsRead = z.object({ ...stamp, total, agents: list(100) });
const plansRead = z.object({ ...stamp, total, plans: list(100) });
const remindersRead = z.object({ ...stamp, total, reminders: list(100) });
const chiefRead = z.object({ ...stamp, messages: list(21) });
const note = z.object({ at: time, text: messagePayload.shape.text });
const detailRead = z.object({
	...stamp,
	task: z
		.object({
			card: taskCard,
			notes: z.array(note).max(20),
			ask: openAskPayload.nullable()
		})
		.nullable()
});
const projectPartPayload = z.object({
	id: z.string().min(1).max(200),
	title: z.string().min(1).max(200),
	category: z.enum(['Pages', 'Components', 'Factories']),
	status: z.string().min(1).max(40),
	summary: z.string().max(1000),
	version: z.string().min(1).max(120).optional()
});
const projectPartsEntryPayload = z.object({
	id: z.string().min(1).max(200),
	name: z.string().min(1).max(200),
	branch: z.string().max(200),
	commit: z.string().max(64),
	parts: list(500)
});
const projectPartsRead = z.object({
	...stamp,
	total,
	projects: list(50)
});

/** Every answer is untrusted. Null means that computer could not read its Tracker. */
function answer<S extends z.ZodType>(schema: S, value: unknown): z.output<S> | null {
	return unavailable.safeParse(value).success ? null : schema.parse(value);
}

/** The rows this Hub can read; the others are left out and counted. */
function readable<S extends z.ZodType>(schema: S, rows: unknown[]) {
	const good = rows.flatMap((row) => {
		const read = schema.safeParse(row);
		return read.success ? [read.data] : [];
	});
	return { good, unreadable: rows.length - good.length };
}

export function parseLinkedOpenAsks(value: unknown): Reads.LinkedOpenAsks | null {
	const read = answer(openAsksRead, value);
	if (!read) return null;
	const { good: asks, unreadable } = readable(openAskPayload, read.asks);
	return { asks, readAt: read.readAt, total: read.total, unreadable };
}

export function parseTasksBoard(value: unknown): Reads.Checked<Reads.HomeTasksBoardRead> | null {
	const read = answer(boardRead, value);
	if (!read) return null;
	let unreadable = 0;
	const columns = read.columns.map((part) => {
		const cards = readable(taskCard, part.cards);
		unreadable += cards.unreadable;
		return { ...part, cards: cards.good };
	});
	return { ...read, columns, unreadable };
}

export function parseTaskDetail(value: unknown): Reads.HomeTaskDetailRead | null {
	return answer(detailRead, value);
}

export function parseChiefMessages(
	value: unknown
): Reads.Checked<Reads.HomeChiefMessagesRead> | null {
	const read = answer(chiefRead, value);
	if (!read) return null;
	const { good: messages, unreadable } = readable(messagePayload, read.messages);
	return { ...read, messages, unreadable };
}

export function parseReminders(value: unknown): Reads.Checked<Reads.HomeRemindersRead> | null {
	const read = answer(remindersRead, value);
	if (!read) return null;
	const { good: reminders, unreadable } = readable(reminderPayload, read.reminders);
	return { ...read, reminders, unreadable };
}

export function parseAgents(value: unknown): Reads.Checked<Reads.HomeAgentsRead> | null {
	const read = answer(agentsRead, value);
	if (!read) return null;
	const { good: agents, unreadable } = readable(agentPayload, read.agents);
	return { ...read, agents, unreadable };
}

export function parsePlans(value: unknown): Reads.Checked<Reads.HomePlansRead> | null {
	const read = answer(plansRead, value);
	if (!read) return null;
	const { good: plans, unreadable } = readable(planPayload, read.plans);
	return { ...read, plans, unreadable };
}

export function parseProjectParts(
	value: unknown
): Reads.Checked<Reads.HomeProjectPartsRead> | null {
	const read = answer(projectPartsRead, value);
	if (!read) return null;
	const entries = readable(projectPartsEntryPayload, read.projects);
	let unreadable = entries.unreadable;
	const projects = entries.good.map((entry) => {
		const parts = readable(projectPartPayload, entry.parts);
		unreadable += parts.unreadable;
		return { ...entry, parts: parts.good };
	});
	return { ...read, projects, unreadable };
}
