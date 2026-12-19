// @harness-uid u_zjp5ubofwd
import {
	homeChatInput,
	listedJob,
	listedEdit
} from '$reports/lib/projects-sessions/hub-home/homeChatInput';
import { z } from 'zod';
import type {
	HomeChatInput,
	HomeChatReceipt,
	HomeAgent,
	HomeOpenAsk,
	HomeReminder,
	OwnerHomeSnapshot
} from '$reports/lib/projects-sessions/hub-home/hubHome.types';
import { deliveryReviewKind } from '../../../../../../../src/utils/projects-sessions/trackerDeliveryReview';
import { sanitizeText } from '$reports/lib/projects-sessions/project-overview/projectOverviewPrivacy';
import type { HomeAnswerOrigin } from '$reports/lib/projects-sessions/hub-home/homeChat.types';
import { deliverHomeMessage } from './homeTrackerMessage';

const trackerOrigin = 'http://127.0.0.1:7701';

/** Checks the fresh projected item, including the question, before one fixed Tracker write. */
export async function deliverHomeChat(
	input: HomeChatInput,
	home: Pick<OwnerHomeSnapshot, 'agents' | 'openAsks' | 'reminders'> &
		Partial<Pick<OwnerHomeSnapshot, 'scheduled' | 'overdue'>>,
	fetcher: typeof fetch = fetch,
	origin?: HomeAnswerOrigin
): Promise<HomeChatReceipt> {
	if (input.kind.startsWith('task-')) return { id: input.id, status: 'refused' };
	if (input.kind === 'reminder-create') return saveReminder(input, fetcher);
	if (input.kind === 'message') return deliverHomeMessage(input, home, fetcher);
	const id = input.id;
	const write = homeWrite(input, home, origin);
	if (!write) return { id, status: 'refused' };
	const { path, body } = write;
	try {
		const response = await fetcher(trackerOrigin + path, {
			method: 'POST',
			body: JSON.stringify(body),
			headers: { 'Content-Type': 'application/json' },
			credentials: 'omit',
			redirect: 'error',
			signal: AbortSignal.timeout(4000)
		});
		await response.body?.cancel();
		return { id, status: deliveryStatus(response) };
	} catch {
		return { id, status: 'unconfirmed' };
	}
}

function homeWrite(
	input: HomeChatInput,
	home: Parameters<typeof deliverHomeChat>[1],
	origin?: HomeAnswerOrigin
) {
	if (input.reminderVersion) return reminderEdit(input, home.reminders);
	if (input.kind.startsWith('job-'))
		return jobWrite(input, [...(home.scheduled ?? []), ...(home.overdue ?? [])]);
	return input.armed ? reminderWrite(input, home.reminders) : chatWrite(input, home, origin);
}

function jobWrite(input: HomeChatInput, jobs?: OwnerHomeSnapshot['scheduled']) {
	if (!listedJob(input, jobs) || !/^[a-z0-9-]+$/i.test(input.itemId)) return null;
	return {
		path: '/items/' + input.itemId + '/' + input.kind,
		body: { expected_updated_at: input.jobVersion }
	};
}

function chatWrite(
	input: HomeChatInput,
	home: Pick<OwnerHomeSnapshot, 'agents' | 'openAsks'>,
	origin: HomeAnswerOrigin | undefined
) {
	const ask = home.openAsks?.find(
		(entry) => entry.itemId === input.itemId && entry.agentId === input.agentId
	);
	const path = chatPath(input, home.agents, ask);
	const text = path ? deliverableText(input, ask) : null;
	return path && text !== null ? { path, body: chatBody(input, text, ask, origin) } : null;
}

/** Done and snooze go only to a listed personal reminder still armed for the time shown. */
function reminderWrite(input: HomeChatInput, reminders: HomeReminder[] = []) {
	const listed = reminders.some(
		(entry) => entry.itemId === input.itemId && entry.at === input.armed
	);
	if (!listed || !/^[a-z0-9-]+$/i.test(input.itemId)) return null;
	const path = `/items/${input.itemId}`;
	const by = 'Daniel via Hub';
	return input.kind === 'reminder-snooze'
		? { path: path + '/remind', body: { at: input.until, by } }
		: { path: path + '/done', body: { occurrence: input.armed, by } };
}

/** The sanitized text to write, or null when it or the tapped option does not fit the ask. */
function deliverableText(input: HomeChatInput, ask: HomeOpenAsk | undefined): string | null {
	const text = sanitizeText(input.text).trim();
	if (!text || text.length > 2000) return null;
	if (input.option !== undefined && !validTap(input, ask, text)) return null;
	return text;
}

function deliveryStatus(response: Response): HomeChatReceipt['status'] {
	if (response.ok) return 'sent';
	return response.status < 500 ? 'refused' : 'unconfirmed';
}

function chatBody(
	input: HomeChatInput,
	text: string,
	ask: HomeOpenAsk | undefined,
	origin: HomeAnswerOrigin | undefined
) {
	if (input.kind !== 'answer') return { text: 'Hub message: ' + text };
	// Only the fresh Tracker item can mark a disposable question as automation-owned.
	const by = ask?.title.startsWith('[QA automation] ') ? 'QA automation via Hub' : 'Daniel via Hub';
	const source = {
		by,
		answer_origin: origin,
		...(deliveryReviewKind(ask?.question) && { review_question: ask?.question })
	};
	return input.option === undefined
		? {
				answer: text,
				...(input.confirmed === true && { confirmed: true }),
				...source,
				...(input.reviewScreenshot && { review_screenshot: input.reviewScreenshot })
			}
		: { option: input.option, confirmed: input.confirmed === true, ...source };
}

/** A tap names one of the open ask's own options, and a deploy, money or secret ask is confirmed. */
function validTap(input: HomeChatInput, ask: HomeOpenAsk | undefined, text: string) {
	const chosen = ask?.options[(input.option ?? 0) - 1];
	if (!chosen || chosen.label !== text) return false;
	return !ask?.confirm || input.confirmed === true;
}

/** An answer goes to an open ask; a note goes to its agent's current item. */
function chatPath(input: HomeChatInput, agents: HomeAgent[], ask: HomeOpenAsk | undefined) {
	if (!/^[a-z0-9-]+$/i.test(input.itemId)) return null;
	const open =
		input.kind === 'answer'
			? ask?.question === input.question
			: input.kind === 'note' &&
				agents.some((entry) => entry.id === input.agentId && entry.itemId === input.itemId);
	return open ? `/items/${input.itemId}/${input.kind}` : null;
}

async function saveReminder(input: HomeChatInput, fetcher: typeof fetch): Promise<HomeChatReceipt> {
	const { id } = input;
	const parsed = homeChatInput.safeParse(input);
	if (!parsed.success) return { id, status: 'refused' };
	const { text, armed, itemId } = parsed.data;
	const agent = itemId === 'new:personal' ? 'personal' : 'harness';
	try {
		const res = await fetcher(trackerOrigin + '/items', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			credentials: 'omit',
			redirect: 'error',
			signal: AbortSignal.timeout(4000),
			body: JSON.stringify({ kind: 'reminder', agent, title: text, remind_at: armed })
		});
		if (res.status !== 201) return { id, status: res.ok ? 'unconfirmed' : deliveryStatus(res) };
		const saved = z
			.object({
				kind: z.literal('reminder'),
				agent: z.literal(agent),
				remind_at: z.literal(armed),
				title: z.literal(text),
				id: z.string().min(1)
			})
			.safeParse(await res.json());
		if (saved.success) return { id, status: 'sent', messageId: saved.data.id };
	} catch {
		/* Unknown writes must not be reported as saved. */
	}
	return { id, status: 'unconfirmed' };
}

function reminderEdit(input: HomeChatInput, reminders?: HomeReminder[]) {
	if (!listedEdit(input, reminders) || !homeChatInput.safeParse(input).success) return null;
	return {
		path: '/items/' + input.itemId + '/' + input.kind,
		body: { expected_updated_at: input.reminderVersion, title: input.text, remind_at: input.until }
	};
}
