// @harness-uid u_vqnqshfas2
import type {
	ModelChatError,
	ModelChatSessionAdapter
} from '../../../adapters/agents-providers/AgyChatSessionAdapter.types';
import type {
	TrackerDeliveryRequest,
	TrackerDeliveryResult
} from '../TrackerNotificationService.types';

const retryableCodes = new Set<ModelChatError['code']>([
	'busy',
	'stopped',
	'timeout',
	'exit',
	'process'
]);

/** Delivers one serialized turn to an active ModelChatSessionAdapter, returning its reply if any. */
export async function sendChiefChatTurn(
	adapter: ModelChatSessionAdapter | undefined,
	text: string
): Promise<TrackerDeliveryResult> {
	if (!adapter)
		return { status: 'rejected', error: 'Chief of Staff session is unavailable', busy: true };
	if (adapter.status === 'responding' || adapter.status === 'tool')
		return { status: 'rejected', error: 'Chief of Staff session is busy', busy: true };
	if (adapter.status === 'stopped')
		return { status: 'rejected', error: 'Chief of Staff session is stopped', busy: true };
	try {
		const reply = (await adapter.sendTurn(text)).trim();
		return reply ? { status: 'sent', reply } : { status: 'sent' };
	} catch (error) {
		return rejectChatError(error);
	}
}

/** Formats a Tracker notification request body into plain prompt text for a chat adapter turn. */
export function formatChiefNotificationPrompt(request: TrackerDeliveryRequest): string {
	try {
		const parsed = JSON.parse(request.body) as {
			event?: string;
			text?: string;
			items?: {
				event?: string;
				item_id?: string;
				title?: string;
				question?: string;
				reason?: string;
			}[];
		};
		if (typeof parsed.text === 'string' && parsed.text.trim()) return parsed.text.trim();
		if (Array.isArray(parsed.items) && parsed.items.length) {
			const lines = parsed.items.map((item) => {
				const tag = item.item_id ? `[${item.item_id.slice(0, 6)}] ` : '';
				const detail = item.question ?? item.reason ?? '';
				return `${(item.event ?? 'event').toUpperCase()} ${tag}${item.title ?? ''}${detail ? ` - ${detail}` : ''}`.trim();
			});
			return `Tracker digest (${request.id}): ${lines.join(' | ')}`;
		}
	} catch {
		// Fall through to raw body when the payload is not JSON.
	}
	return request.body;
}

function rejectChatError(error: unknown): TrackerDeliveryResult {
	if (!(error instanceof Error)) return { status: 'rejected', error: 'Chief of Staff turn failed' };
	const code = 'code' in error ? (error as ModelChatError).code : undefined;
	const busy = code ? retryableCodes.has(code) : false;
	return {
		status: 'rejected',
		error: error.message || 'Chief of Staff turn failed',
		...(busy && { busy: true })
	};
}
