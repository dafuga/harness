import type {
	OutgoingChannel,
	OutgoingDraftReceipt,
	OutgoingDraftRevisionRef,
	OutgoingMessage,
	OutgoingThreadRef
} from './outgoingDraft.types';
import { OutgoingDraftError } from './OutgoingDraftError';

const CHANNELS = new Set<OutgoingChannel>([
	'gmail',
	'slack',
	'imessage',
	'sms',
	'telegram',
	'github-comment',
	'post'
]);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ITEM_ID_RE = /^[a-z0-9]{10}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const E164_RE = /^\+[1-9][0-9]{6,14}$/;
const CONTROL_CHAR_RE = /\p{Cc}/u;

const encoder = new TextEncoder();

/** Canonical deterministic JSON representation so approved bytes are invariant. */
export function canonicalDraftJson(message: OutgoingMessage): string {
	const canonical: Record<string, unknown> = {
		account: message.account,
		body: message.body,
		cc: [...message.cc],
		channel: message.channel,
		...(message.subject !== undefined ? { subject: message.subject } : {}),
		...(message.thread !== undefined ? { thread: canonicalThread(message.thread) } : {}),
		to: [...message.to]
	};
	return JSON.stringify(canonical);
}

/** Exact UTF-8 bytes of a canonical outgoing draft message. */
export function canonicalDraftBytes(message: OutgoingMessage): Uint8Array {
	return encoder.encode(canonicalDraftJson(message));
}

/** Lowercase hex SHA-256 digest of exact UTF-8 draft bytes. */
export async function sha256Hex(bytes: Uint8Array): Promise<string> {
	const copy = new Uint8Array(bytes.byteLength);
	copy.set(bytes);
	const digest = await crypto.subtle.digest('SHA-256', copy.buffer);
	return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function parseCreateDraft(input: unknown): {
	id: string;
	itemId: string;
	message: OutgoingMessage;
} {
	const obj = requirePlainObject(input, 'invalid draft');
	assertAllowedKeys(obj, ['id', 'itemId', 'message'], 'invalid draft');
	const id = requireUuid(obj.id, 'invalid draft');
	if (typeof obj.itemId !== 'string' || !ITEM_ID_RE.test(obj.itemId))
		throw new OutgoingDraftError('invalid draft');
	return { id, itemId: obj.itemId, message: parseDraftMessage(obj.message) };
}

export function parseDraftEdit(input: unknown, current: OutgoingMessage): OutgoingMessage {
	const obj = requirePlainObject(input, 'invalid draft edit');
	assertAllowedKeys(obj, ['to', 'cc', 'subject', 'body'], 'invalid draft edit');
	const fields = parseEditableFields(obj, 'invalid draft edit');
	const next: OutgoingMessage = {
		channel: current.channel,
		account: current.account,
		...(current.thread ? { thread: current.thread } : {}),
		...fields
	};
	validateChannelRules(next);
	return next;
}

export function parseDraftRevision(input: unknown): OutgoingDraftRevisionRef {
	const obj = requirePlainObject(input, 'invalid draft revision');
	assertAllowedKeys(obj, ['id', 'revision'], 'invalid draft revision');
	const id = requireUuid(obj.id, 'invalid draft revision');
	const rev = obj.revision;
	if (typeof rev !== 'number' || !Number.isInteger(rev) || rev < 1)
		throw new OutgoingDraftError('invalid draft revision');
	return { id, revision: rev };
}

export function isValidReceipt(value: unknown): value is OutgoingDraftReceipt {
	if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
	const obj = value as Record<string, unknown>;
	const keys = Object.keys(obj);
	if (keys.some((k) => k !== 'reference' && k !== 'url')) return false;
	if (!isValidLabel(obj.reference)) return false;
	if (obj.url !== undefined && !isSafeHttpUrl(obj.url)) return false;
	return true;
}

function parseDraftMessage(input: unknown): OutgoingMessage {
	const obj = requirePlainObject(input, 'invalid draft');
	assertAllowedKeys(
		obj,
		['channel', 'account', 'to', 'cc', 'subject', 'thread', 'body'],
		'invalid draft'
	);
	const channel = obj.channel;
	if (typeof channel !== 'string' || !CHANNELS.has(channel as OutgoingChannel))
		throw new OutgoingDraftError('invalid draft');
	const account = requireLabel(obj.account, 'invalid draft');
	const thread = obj.thread === undefined ? undefined : parseThread(obj.thread);
	const fields = parseEditableFields(obj, 'invalid draft');
	const message: OutgoingMessage = {
		channel: channel as OutgoingChannel,
		account,
		...(thread ? { thread } : {}),
		...fields
	};
	validateChannelRules(message);
	return message;
}

function parseEditableFields(obj: Record<string, unknown>, message: string) {
	const to = parseAddresses(obj.to, 1, message);
	const cc = parseAddresses(obj.cc, 0, message);
	const subject = obj.subject === undefined ? undefined : requireLabel(obj.subject, message);
	const body = requireBody(obj.body, message);
	return { to, cc, ...(subject !== undefined ? { subject } : {}), body };
}

function parseAddresses(value: unknown, min: number, message: string): string[] {
	if (!Array.isArray(value) || value.length < min || value.length > 30)
		throw new OutgoingDraftError(message);
	return value.map((entry) => {
		const trimmed = requireLabel(entry, message);
		if (trimmed.length > 254) throw new OutgoingDraftError(message);
		return trimmed;
	});
}

function parseThread(value: unknown): OutgoingThreadRef {
	const obj = requirePlainObject(value, 'invalid draft');
	assertAllowedKeys(obj, ['id', 'label', 'url'], 'invalid draft');
	const id = requireLabel(obj.id, 'invalid draft');
	const label = requireLabel(obj.label, 'invalid draft');
	if (obj.url !== undefined && !isSafeHttpUrl(obj.url))
		throw new OutgoingDraftError('invalid draft');
	return { id, label, ...(typeof obj.url === 'string' ? { url: obj.url } : {}) };
}

function validateChannelRules(message: OutgoingMessage): void {
	if (message.channel === 'gmail') {
		const invalid = [...message.to, ...message.cc].some((addr) => !EMAIL_RE.test(addr));
		if (invalid) throw new OutgoingDraftError('invalid email recipient');
		return;
	}
	if (message.cc.length > 0 || message.subject !== undefined || message.to.length !== 1)
		throw new OutgoingDraftError('invalid channel destination');
	if (message.channel === 'sms' && !E164_RE.test(message.to[0]))
		throw new OutgoingDraftError('invalid SMS recipient');
}

function canonicalThread(thread: OutgoingThreadRef): Record<string, string> {
	return {
		id: thread.id,
		label: thread.label,
		...(thread.url !== undefined ? { url: thread.url } : {})
	};
}

function requirePlainObject(value: unknown, message: string): Record<string, unknown> {
	if (!value || typeof value !== 'object' || Array.isArray(value))
		throw new OutgoingDraftError(message);
	return value as Record<string, unknown>;
}

function assertAllowedKeys(obj: Record<string, unknown>, allowed: readonly string[], msg: string) {
	const set = new Set(allowed);
	if (Object.keys(obj).some((k) => !set.has(k))) throw new OutgoingDraftError(msg);
}

function requireUuid(value: unknown, message: string): string {
	if (typeof value !== 'string' || !UUID_RE.test(value)) throw new OutgoingDraftError(message);
	return value.toLowerCase();
}

function requireLabel(value: unknown, message: string): string {
	if (!isValidLabel(value)) throw new OutgoingDraftError(message);
	return value.trim();
}

function isValidLabel(value: unknown): value is string {
	if (typeof value !== 'string') return false;
	const trimmed = value.trim();
	return trimmed.length >= 1 && trimmed.length <= 256 && !CONTROL_CHAR_RE.test(trimmed);
}

function requireBody(value: unknown, message: string): string {
	if (typeof value !== 'string' || value.length < 1 || value.length > 16_000)
		throw new OutgoingDraftError(message);
	if (!/\S/u.test(value) || CONTROL_CHAR_RE.test(value.replace(/[\t\n\r]/g, '')))
		throw new OutgoingDraftError(message);
	return value;
}

function isSafeHttpUrl(value: unknown): value is string {
	if (typeof value !== 'string' || value.length > 2048) return false;
	try {
		const url = new URL(value);
		return (
			(url.protocol === 'http:' || url.protocol === 'https:') && !url.username && !url.password
		);
	} catch {
		return false;
	}
}
