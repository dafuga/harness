// @harness-uid u_32lujrawop
import { sanitizeCosTranscriptText } from '../../../../../../src/utils/projects-sessions/cosTranscript';
import type { CosTranscriptSnapshot } from '../../../../../../src/utils/projects-sessions/cosTranscript.types';
import type {
	HomeChatInput,
	HomeChatReceipt,
	HomeMessage
} from '$reports/lib/projects-sessions/hub-home/hubHome.types';
import { messageStatusText } from './hubHomePresentation';

/** Only the Tracker receipt is shown until the same prompt arrives in Claude's transcript. */
export function cosChatPending(transcript: CosTranscriptSnapshot, thread: HomeMessage[]) {
	const echoed = new Set(transcript.entries.flatMap((entry) => entry.messageId ?? []));
	const beginning = transcript.entries[0]?.at;
	const replies = new Set(
		transcript.entries
			.filter((entry) => entry.kind === 'assistant')
			.map((entry) => comparable(entry.text))
	);
	return thread
		.filter((entry) =>
			entry.from === 'you'
				? !entry.messageId || !echoed.has(entry.messageId)
				: Boolean(entry.replyTo) && !replies.has(comparable(entry.text))
		)
		.filter((entry) => !beginning || entry.status === 'stored' || entry.at >= beginning)
		.map((entry) => ({ ...entry, text: sanitizeCosTranscriptText(entry.text) }));
}

function comparable(text: string) {
	return sanitizeCosTranscriptText(text).replace(/[*_`]/g, '').replace(/\s+/g, ' ').trim();
}

export function cosChatStatus(message: HomeMessage) {
	if (message.status === 'stored') return message.reason ? 'Queued' : 'Sending…';
	if (message.status === 'delivered' || message.status === 'acknowledged') return 'Delivered';
	return messageStatusText(message, 'Chief of Staff');
}

export function cosChatSubmission(
	message: HomeChatInput,
	receipt: HomeChatReceipt
): HomeMessage | undefined {
	if (receipt.status !== 'sent' && receipt.status !== 'queued') return undefined;
	return {
		id: `sent-${message.id}`,
		messageId: receipt.messageId,
		text: sanitizeCosTranscriptText(message.text),
		at: new Date().toISOString(),
		from: 'you',
		status: 'stored'
	};
}
