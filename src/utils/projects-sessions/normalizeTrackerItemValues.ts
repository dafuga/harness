// @harness-uid u_dv4lnm54rz
import { normalizeTrackerCron } from './normalizeTrackerCron';
import { trackerIsoTime, trackerTimeZone, validateTrackerTimeZone } from './normalizeTrackerDue';
import { trackerItemError } from './trackerItemError';
import { trackerItemValueOr } from './trackerItemValueOr';
import { trackerMapLink } from './trackerMapLink';
import type {
	TrackerItemClock,
	TrackerItemInput,
	TrackerItemValue
} from './normalizeTrackerItemFields.types';

const recurringClearValues = new Set<TrackerItemValue>([null, '', 'none']);

export const normalizeTrackerItemValues = {
	blocked_recheck_at: normalizeInstant,
	blocked_approval: normalizeInstant,
	remind_at: normalizeInstant,
	parked_until: normalizeInstant,
	callback: normalizeCallback,
	repo: normalizeRepo,
	map: normalizeMap,
	every: normalizeRecurrence,
	every_tz: normalizeTimeZone,
	occurrence: normalizeInstant,
	missed: normalizeInstant,
	last_result: normalizeResult,
	auto: normalizeLaunchToken
};

export function normalizeText(value: TrackerItemValue): string | null {
	return value === null || value === '' ? null : String(value).trim();
}

export function normalizeCallback(value: TrackerItemValue, clock: TrackerItemClock): string | null {
	if (value === null || value === '') return null;
	if (!value || typeof value !== 'object') {
		throw trackerItemError('callback must be {url} or {cmd}');
	}
	const target = value as TrackerItemInput;
	const node = trackerItemValueOr(target.node, clock.node);
	if (target.url) return JSON.stringify({ url: validateCallbackUrl(target.url), node });
	if (target.cmd && String(target.cmd).trim())
		return JSON.stringify({ cmd: String(target.cmd), node });
	throw trackerItemError('callback must have url or cmd');
}

function validateCallbackUrl(value: TrackerItemValue): string {
	const text = String(value);
	let url: URL;
	try {
		url = new URL(text);
	} catch {
		throw trackerItemError('callback url is not a valid URL');
	}
	if (!/^https?:$/.test(url.protocol)) throw trackerItemError('callback url must be http(s)');
	return text;
}

export function normalizeRepo(value: TrackerItemValue): string | null {
	const repo = normalizeText(value);
	if (repo && !repo.startsWith('/') && !repo.startsWith('~')) {
		throw trackerItemError('repo must be an absolute path');
	}
	return repo;
}

export function normalizeMap(value: TrackerItemValue): string | null {
	const text = normalizeText(value);
	if (!text || text.toLowerCase() === 'none') return null;
	const link = trackerMapLink(text);
	if (!link)
		throw trackerItemError(
			'map must be a GitHub issue URL, like https://github.com/<owner>/<repo>/issues/<number>, or none to clear it'
		);
	return link.url;
}

export function normalizeRecurrence(
	value: TrackerItemValue,
	clock: TrackerItemClock,
	input: TrackerItemInput
): string | null {
	if (clearsTrackerRecurrence(value)) return null;
	return normalizeTrackerCron(
		value,
		String(trackerItemValueOr(input.every_tz, trackerTimeZone)),
		clock.now
	);
}

export function clearsTrackerRecurrence(value: TrackerItemValue): boolean {
	return recurringClearValues.has(value);
}

export function normalizeTimeZone(value: TrackerItemValue): string | null {
	const timeZone = normalizeText(value);
	if (timeZone) validateTrackerTimeZone(timeZone);
	return timeZone;
}

export function normalizeInstant(value: TrackerItemValue): string | null {
	return value === null || value === '' ? null : trackerIsoTime(Date.parse(value as string));
}

export function normalizeResult(value: TrackerItemValue): string | null {
	if (value === null || value === '') return null;
	return typeof value === 'string' ? value : JSON.stringify(value);
}

export function normalizeLaunchToken(
	value: TrackerItemValue,
	clock: TrackerItemClock
): string | null {
	const token = readTrackerLaunchToken(value);
	if (token !== true) return token;
	if (!clock.launchNonce) throw new TypeError('A Tracker launch nonce is required');
	return `${clock.node}@${trackerIsoTime(clock.now)}#${clock.launchNonce}`;
}

export function requestsTrackerLaunch(value: TrackerItemValue): boolean {
	return value !== undefined && Boolean(readTrackerLaunchToken(value));
}

function readTrackerLaunchToken(value: TrackerItemValue): string | true | null {
	if ([null, '', false, 0, '0', 'false'].includes(value as string | number | boolean | null)) {
		return null;
	}
	if (value === true || value === 1 || value === '1' || value === 'true') return true;
	return String(value);
}
