// @harness-uid u_zjp5ubofwd
import type {
	HomeChatInput,
	HomeChatReceipt,
	HomeAgent,
	HomeOpenAsk,
	HomeReminder,
	OwnerHomeSnapshot
} from '$reports/lib/projects-sessions/hub-home/hubHome.types';
import { deliveryReviewKind } from '../../../../../../../src/utils/projects-sessions/trackerDeliveryReview';
import { resolveHomeAnswer } from '$reports/lib/projects-sessions/hub-home/homeDirectAgents';
import { sanitizeText } from '$reports/lib/projects-sessions/project-overview/projectOverviewPrivacy';
import { deliverHomeMessage } from './homeTrackerMessage';

const trackerOrigin = 'http://127.0.0.1:7701';

/** Checks the fresh projected item, including the question, before one fixed Tracker write. */
export async function deliverHomeChat(
	input: HomeChatInput,
	home: Pick<OwnerHomeSnapshot, 'agents' | 'openAsks' | 'reminders'>,
	fetcher: typeof fetch = fetch
): Promise<HomeChatReceipt> {
	if (input.kind === 'message') return deliverHomeMessage(input, home, fetcher);
	const id = input.id;
	const write = input.armed ? reminderWrite(input, home.reminders) : chatWrite(input, home);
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

function chatWrite(input: HomeChatInput, home: Pick<OwnerHomeSnapshot, 'agents' | 'openAsks'>) {
	const ask = home.openAsks?.find(
		(entry) => entry.itemId === input.itemId && entry.agentId === input.agentId
	);
	const resolved = input.kind === 'answer' ? resolveHomeAnswer(input, ask) : input;
	if (!resolved) return null;
	const path = chatPath(resolved, home.agents);
	const text = sanitizeText(resolved.text).trim();
	return path && text && text.length <= 2000 ? { path, body: chatBody(resolved, text, ask) } : null;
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

function deliveryStatus(response: Response): HomeChatReceipt['status'] {
	if (response.ok) return 'sent';
	return response.status < 500 ? 'refused' : 'unconfirmed';
}

function reviewedAsk(input: HomeChatInput, label: string) {
	if (!input.choice) return {};
	return {
		reviewed_ask: {
			question: input.question,
			label,
			effect: input.choice.effect,
			confirm: input.choice.confirm ?? null,
			since: input.choice.since
		}
	};
}

function chatBody(input: HomeChatInput, text: string, ask: HomeOpenAsk | undefined) {
	if (input.kind !== 'answer') return { text: 'Hub message: ' + text };
	// Only the fresh Tracker item can mark a disposable question as automation-owned.
	const by = ask?.title.startsWith('[QA automation] ') ? 'QA automation via Hub' : 'Daniel via Hub';
	const review = deliveryReviewKind(ask?.question) ? { review_question: ask?.question } : {};
	return input.option === undefined
		? {
				answer: text,
				by,
				...review,
				...(input.reviewScreenshot && { review_screenshot: input.reviewScreenshot })
			}
		: {
				option: input.option,
				confirmed: input.confirmed === true,
				by,
				...review,
				...reviewedAsk(input, text)
			};
}

/** An answer goes to an open ask; a note goes to its agent's current item. */
function chatPath(input: HomeChatInput, agents: HomeAgent[]) {
	if (!/^[a-z0-9-]+$/i.test(input.itemId)) return null;
	const open =
		input.kind === 'answer' ||
		(input.kind === 'note' &&
			agents.some((entry) => entry.id === input.agentId && entry.itemId === input.itemId));
	return open ? `/items/${input.itemId}/${input.kind}` : null;
}
