// @harness-uid u_shlebgkfvv
import {
	trackerPrivateName,
	trackerNonWorkAgent
} from '../../../../../../src/utils/projects-sessions/trackerUnattendedHold';
import type { HomeChatInput, OwnerHomeSnapshot } from './hubHome.types';
import { z } from 'zod';
import {
	deliveryReviewKind,
	isReviewScreenshot,
	reviewScreenshotMax
} from '../../../../../../src/utils/projects-sessions/trackerDeliveryReview';
import { sanitizeText } from '../project-overview/projectOverviewPrivacy';

const text = z
	.string()
	.max(2000)
	.transform((value) => sanitizeText(value));
const id = z.string().min(1).max(200);

// Older Tasks clients encoded the button as a Chief of Staff prompt with no work scope.
export function legacyTaskPrompt(input: Pick<HomeChatInput, 'kind' | 'agentId' | 'text'>) {
	return input.kind === 'message' && input.agentId === 'cos' && input.text.startsWith('Add task: ');
}

export const chatId = z.string().uuid();

/** `<computer>#<run>`: one exact Tracker run, never "whichever session is there now". */
export const homeRunId = z.string().regex(/^[^\s#]{1,100}#[1-9][0-9]{0,15}$/);

/**
 * One Home write: a note on an agent's item, an answer to its open ask, a message typed into
 * Chief of Staff's pane (item `cos`) or into the one live run it names, or a reminder tap.
 */
export const homeChatInput = z
	.object({
		id: chatId,
		agentId: id,
		itemId: id,
		kind: z.enum([
			'job-pause',
			'job-resume',
			'job-run',
			'feedback',
			'task-create',
			'task-done',
			'task-reopen',
			'note',
			'answer',
			'message',
			'reminder-edit',
			'reminder-cancel',
			'reminder-create',
			'reminder-done',
			'reminder-snooze'
		]),
		question: text.nullable(),
		text: text.refine((value) => value.trim().length > 0),
		option: z.number().int().min(1).max(4).optional(),
		confirmed: z.literal(true).optional(),
		reviewScreenshot: z.string().max(reviewScreenshotMax).refine(isReviewScreenshot).optional(),
		runId: homeRunId.optional(),
		reminderVersion: z.string().datetime().optional(),
		jobVersion: z.string().datetime().optional(),
		project: z
			.string()
			.min(1)
			.max(200)
			.refine(
				(name) =>
					name === name.trim() &&
					name === sanitizeText(name) &&
					!/^(?:no project|unknown|unassigned)$/i.test(name) &&
					!/[\r\n]/.test(name) &&
					!trackerPrivateName(name) &&
					!trackerNonWorkAgent(name)
			)
			.optional(),
		taskVersion: z.string().datetime().optional(),
		undoOf: chatId.optional(),
		armed: z.string().datetime().optional(),
		until: z.string().datetime().optional()
	})
	.strict()
	.refine((value) => !legacyTaskPrompt(value))
	.refine(
		(v) =>
			v.kind !== 'reminder-create' ||
			(v.agentId === 'cos' &&
				v.question === null &&
				['new:personal', 'new:work'].includes(v.itemId) &&
				v.text.length <= 300 &&
				!/[\r\n]/.test(v.text))
	)
	.refine((v) => v.kind.startsWith('job-') === Boolean(v.jobVersion))
	.refine(
		(v) =>
			!v.jobVersion ||
			(v.agentId === 'cos' && v.question === null && /^[a-z0-9-]{1,100}$/i.test(v.itemId))
	)
	.refine(
		(v) =>
			v.kind !== 'feedback' ||
			(v.itemId === 'feedback' &&
				v.agentId === 'cos' &&
				v.question === null &&
				v.text.startsWith('[Hub '))
	)
	.refine((v) => (v.taskVersion !== undefined) === ['task-done', 'task-reopen'].includes(v.kind))
	.refine((v) =>
		v.kind === 'task-create'
			? Boolean(v.project) &&
				v.itemId === 'new:work' &&
				v.agentId === 'cos' &&
				v.question === null &&
				v.text.length <= 300 &&
				!/[\r\n]/.test(v.text)
			: v.project === undefined
	)
	.refine((v) => (v.undoOf !== undefined) === (v.kind === 'task-reopen'))
	.refine(
		(v) =>
			!v.taskVersion ||
			(v.agentId === 'cos' && v.question === null && /^[a-z0-9]{6,32}$/.test(v.itemId))
	)
	.refine((value) => (value.kind === 'answer') === Boolean(value.question))
	.refine((value) => value.option === undefined || value.kind === 'answer')
	.refine((value) => value.confirmed === undefined || value.kind === 'answer')
	.refine(
		(value) =>
			!value.reviewScreenshot ||
			(value.kind === 'answer' &&
				!value.option &&
				Boolean(deliveryReviewKind(value.question)) &&
				value.text.startsWith('Request changes\n'))
	)
	.refine((value) => value.runId === undefined || value.kind === 'message')
	.refine(
		(value) =>
			value.kind !== 'message' ||
			(value.agentId === 'cos' ? value.itemId === 'cos' && !value.runId : Boolean(value.runId))
	)
	.refine(
		(v) => ['reminder-edit', 'reminder-cancel'].includes(v.kind) === Boolean(v.reminderVersion)
	)
	.refine(
		(v) =>
			!v.reminderVersion ||
			(v.agentId === 'cos' &&
				v.question === null &&
				/^[a-z0-9-]{1,100}$/i.test(v.itemId) &&
				v.text.length <= 300 &&
				!/[\r\n]/.test(v.text))
	)
	.refine(
		(v) =>
			['reminder-create', 'reminder-snooze', 'reminder-done'].includes(v.kind) === Boolean(v.armed)
	)
	.refine(
		(value) =>
			['reminder-snooze', 'reminder-edit'].includes(value.kind) === (value.until !== undefined)
	);

type ListedJob = {
	id: string;
	recurring: boolean;
	source: string;
	paused: boolean;
	jobVersion?: string;
};
/** A schedule change is valid only against the exact active version the owner published. */
export function listedJob(
	message: { itemId: string; kind: string; jobVersion?: string },
	jobs: readonly ListedJob[] = []
) {
	return Boolean(
		message.jobVersion &&
		['job-pause', 'job-resume', 'job-run'].includes(message.kind) &&
		jobs.some(
			(job) =>
				job.id === message.itemId &&
				job.source === 'tracker' &&
				job.recurring &&
				job.jobVersion === message.jobVersion &&
				job.paused === (message.kind === 'job-resume')
		)
	);
}

/** Undefined means a different write family, so callers can continue with their own checks. */
export function scheduleTarget(snapshot: OwnerHomeSnapshot, input: HomeChatInput) {
	if (input.jobVersion)
		return listedJob(input, snapshot.scheduled) || listedJob(input, snapshot.overdue);
	if (input.kind === 'reminder-create') return Array.isArray(snapshot.reminders);
	if (input.reminderVersion) return listedEdit(input, snapshot.reminders);
	if (input.armed)
		return Boolean(
			snapshot.reminders?.some((item) => item.itemId === input.itemId && item.at === input.armed)
		);
	return undefined;
}

export function listedEdit(input: HomeChatInput, reminders: OwnerHomeSnapshot['reminders'] = []) {
	return reminders.some(
		(r) => r.editable && r.itemId === input.itemId && r.updatedAt === input.reminderVersion
	);
}
