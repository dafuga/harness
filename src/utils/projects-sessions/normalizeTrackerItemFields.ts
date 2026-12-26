// @harness-uid u_dv4lnm54rz
import { normalizeTrackerDue } from './normalizeTrackerDue';
import { trackerAskNormalizers } from './trackerAskOptions';
import { trackerItemPriority } from './trackerItemPriority';
import { trackerItemError } from './trackerItemError';
import {
	normalizeTrackerWorkstream,
	normalizeTrackerWorkstreamEvidence
} from './trackerWorkstream';
import { normalizeTrackerManualPresence } from './trackerManualPresence';
import { trackerTextFields as textFields } from './trackerTextFields';
import { normalizeTrackerCheckout } from './trackerCheckout';
import { normalizeText, normalizeTrackerItemValues } from './normalizeTrackerItemValues';
import type {
	TrackerItemClock,
	TrackerItemFields,
	TrackerItemInput,
	TrackerItemValue
} from './normalizeTrackerItemFields.types';

export { clearsTrackerRecurrence, requestsTrackerLaunch } from './normalizeTrackerItemValues';

const kinds = ['task', 'plan', 'goal', 'recurring', 'reminder'];
const statuses = ['open', 'in_progress', 'blocked', 'done', 'ignored'];

const flagFields = new Set([
	'needs_daniel',
	'resolved',
	'deleted',
	'sensitive',
	'schedule_off',
	'adapter_closed'
]);

const normalizeFlag = (value: TrackerItemValue): number =>
	value && value !== '0' && value !== 'false' ? 1 : 0;

const normalizers = {
	blocked_on: normalizeBlockedOn,
	kind: normalizeKind,
	priority: (value: TrackerItemValue) => trackerItemPriority(value),
	status: normalizeStatus,
	title: normalizeTitle,
	due: normalizeTrackerDue,
	start: normalizeTrackerDue,
	workstream: normalizeTrackerWorkstream,
	workstream_evidence: normalizeTrackerWorkstreamEvidence,
	manual_presence: normalizeTrackerManualPresence,
	ignored_until: normalizeTrackerDue,
	checkout: normalizeTrackerCheckout,
	context_limit: normalizeContextLimit,
	...normalizeTrackerItemValues,
	...trackerAskNormalizers
};

export function normalizeTrackerItemFields(
	input: TrackerItemInput,
	clock: TrackerItemClock
): TrackerItemFields {
	const fields: TrackerItemFields = {};
	for (const [key, value] of Object.entries(input)) {
		if (value !== undefined) fields[key] = normalizeField(key, value, clock, input);
	}
	return fields;
}

function normalizeField(
	key: string,
	value: TrackerItemValue,
	clock: TrackerItemClock,
	input: TrackerItemInput
): string | number | null {
	if (textFields.has(key)) return normalizeText(value);
	if (flagFields.has(key)) return normalizeFlag(value);
	if (!Object.hasOwn(normalizers, key)) throw trackerItemError(`unknown field "${key}"`);
	return normalizers[key as keyof typeof normalizers](value, clock, input);
}

/** The upstream item a blocked wait depends on, stored as the given id or unique prefix. */
export function normalizeBlockedOn(value: TrackerItemValue): string | null {
	const text = normalizeText(value);
	if (text === null) return null;
	const ref = text.toLowerCase();
	if (!/^[a-z0-9]{6,10}$/.test(ref))
		throw trackerItemError('blocked_on must be an item id or prefix: 6 to 10 letters or digits');
	return ref;
}

function normalizeContextLimit(value: TrackerItemValue): number | null {
	if (value === null || value === 'default') return null;
	const tokens = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value;
	if (typeof tokens !== 'number' || !Number.isInteger(tokens) || tokens < 1 || tokens > 200_000)
		throw trackerItemError('context limit must be a whole number from 1 to 200000, or default');
	return tokens;
}

function normalizeKind(value: TrackerItemValue): string {
	if (typeof value !== 'string' || !kinds.includes(value)) {
		throw trackerItemError(`kind must be one of ${kinds.join(', ')}`);
	}
	return value;
}

function normalizeStatus(value: TrackerItemValue): string {
	const normalized = String(value)
		.toLowerCase()
		.replace(/[\s-]+/g, '_');
	const status = normalized === 'inprogress' ? 'in_progress' : normalized;
	if (!statuses.includes(status)) {
		throw trackerItemError('status must be open, in_progress, blocked, done or ignored');
	}
	return status;
}

function normalizeTitle(value: TrackerItemValue): string {
	const title = String(value).trim();
	if (!title) throw trackerItemError('title must not be empty');
	return title;
}
