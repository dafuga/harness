import { TrackerHubInputError } from '../protocol/TrackerHubInputError';
import type { PhoneReplicaAction, PhoneReplicaIntent, StoredPhoneItem } from './phoneReplica.types';
import { parseAskOptions } from './phoneReplicaProjectionMeta';
import { sanitizePhoneText, utf8ByteLength } from './phoneReplicaSanitize';

const opaqueHash = /^[a-f0-9]{64}$/;
const uuidv4 = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const itemIdPattern = /^[a-z0-9_-]{1,80}$/;

const allowedFields = new Set([
	'version',
	'intentId',
	'itemId',
	'action',
	'text',
	'revision',
	'expectedStatus',
	'option',
	'confirmed'
]);

export const phoneReplicaActions: Readonly<
	Record<PhoneReplicaAction, { field: string; required: boolean }>
> = {
	note: { field: 'text', required: true },
	flag: { field: 'question', required: true },
	answer: { field: 'answer', required: true },
	block: { field: 'reason', required: true },
	ignore: { field: 'reason', required: true },
	start: { field: 'note', required: false },
	reopen: { field: 'note', required: false },
	unblock: { field: 'note', required: false },
	done: { field: 'note', required: false },
	unignore: { field: 'note', required: false },
	remind: { field: 'at', required: true },
	resolve: { field: 'answer', required: false }
};

export const needsOpenFlag: ReadonlySet<PhoneReplicaAction> = new Set(['answer', 'resolve']);
export const statusGuarded: ReadonlySet<PhoneReplicaAction> = new Set([
	'start',
	'reopen',
	'block',
	'unblock',
	'resolve',
	'done',
	'remind',
	'ignore',
	'unignore'
]);

export function parsePhoneIntent(fields: Record<string, unknown>): PhoneReplicaIntent {
	checkEnvelope(fields);
	const validAction = parseAction(fields.action);
	return {
		itemId: parseToken(fields.itemId, itemIdPattern, 'invalid phone item id'),
		intentId: parseToken(fields.intentId, uuidv4, 'invalid phone intent id'),
		action: validAction,
		text: parseIntentText(validAction, fields.text),
		revision: parseRevision(validAction, fields.revision ?? null),
		expectedStatus: parseExpectedStatus(validAction, fields.expectedStatus ?? null),
		...parseChoice(validAction, fields)
	};
}

function checkEnvelope(fields: Record<string, unknown>): void {
	if (fields.version !== 1 || Object.keys(fields).some((key) => !allowedFields.has(key))) {
		throw new TrackerHubInputError(400, 'invalid phone write version or fields');
	}
}

function parseToken(value: unknown, pattern: RegExp, message: string): string {
	if (typeof value === 'string' && pattern.test(value)) return value;
	throw new TrackerHubInputError(400, message);
}

function parseAction(value: unknown): PhoneReplicaAction {
	if (typeof value === 'string' && Object.hasOwn(phoneReplicaActions, value)) {
		return value as PhoneReplicaAction;
	}
	throw new TrackerHubInputError(400, 'invalid phone action');
}

export function planPhoneMutation(
	intent: PhoneReplicaIntent,
	item: StoredPhoneItem,
	now: number
): Record<string, unknown> | undefined {
	const at = new Date(now).toISOString();
	switch (intent.action) {
		case 'note':
			return { 'note+': intent.text };
		case 'flag':
			return {
				needs_daniel: 1,
				resolved: 0,
				question: intent.text,
				'note+': `flagged: ${intent.text}`
			};
		case 'answer':
			return planAnswer(intent, item, at);
		case 'resolve':
			return {
				resolved: 1,
				answered_at: at,
				...(intent.text ? { answer: intent.text, 'note+': intent.text } : {})
			};
		case 'block':
			return { status: 'blocked', blocked_reason: intent.text, 'note+': `blocked: ${intent.text}` };
		case 'ignore':
			return { status: 'ignored', 'note+': `ignored: ${intent.text}` };
		case 'remind':
			return { remind_at: intent.text, 'note+': `remind: ${intent.text}` };
		default:
			return planLifecycle(intent.action, intent.text);
	}
}

function planAnswer(
	intent: PhoneReplicaIntent,
	item: StoredPhoneItem,
	at: string
): Record<string, unknown> | undefined {
	let answer = intent.text;
	if (intent.option !== null) {
		const options = parseAskOptions(
			typeof item.state.options === 'string' ? item.state.options : null
		);
		const chosen = options[intent.option - 1];
		if (!chosen) return undefined;
		answer = chosen.label;
	}
	if (item.state.confirm && !intent.confirmed) return undefined;
	return {
		resolved: 1,
		answer,
		answered_at: at,
		answer_origin: 'iphone',
		...(intent.option !== null ? { answer_option: String(intent.option) } : {}),
		'note+': `answer: ${answer}`
	};
}

function planLifecycle(action: PhoneReplicaAction, text: string): Record<string, unknown> {
	const statusByAction: Partial<Record<PhoneReplicaAction, string>> = {
		start: 'in_progress',
		reopen: 'open',
		unblock: 'open',
		done: 'done',
		unignore: 'open'
	};
	return { status: statusByAction[action], ...(text ? { 'note+': text } : {}) };
}

function parseIntentText(action: PhoneReplicaAction, text: unknown): string {
	if (
		typeof text !== 'string' ||
		(phoneReplicaActions[action].required && !text.trim()) ||
		utf8ByteLength(text) > 512 ||
		sanitizePhoneText(text) !== text
	) {
		throw new TrackerHubInputError(400, 'invalid phone write text');
	}
	return text;
}

function parseExpectedStatus(action: PhoneReplicaAction, status: unknown): string | null {
	if (!statusGuarded.has(action)) {
		if (status === null) return null;
		throw new TrackerHubInputError(400, 'invalid phone expected status');
	}
	if (typeof status === 'string' && /^[a-z_]{2,20}$/.test(status)) return status;
	throw new TrackerHubInputError(400, 'invalid phone expected status');
}

function parseRevision(action: PhoneReplicaAction, revision: unknown): string | null {
	if (action === 'note' && revision === null) return null;
	if (action !== 'note' && typeof revision === 'string' && opaqueHash.test(revision))
		return revision;
	throw new TrackerHubInputError(400, 'invalid phone attention revision');
}

function parseChoice(action: PhoneReplicaAction, fields: Record<string, unknown>) {
	const { option = null, confirmed = false } = fields;
	const valid =
		typeof confirmed === 'boolean' &&
		(option === null ||
			(action === 'answer' &&
				Number.isInteger(option) &&
				Number(option) >= 1 &&
				Number(option) <= 4));
	if (!valid) throw new TrackerHubInputError(400, 'invalid phone option');
	return { option: option as number | null, confirmed };
}
