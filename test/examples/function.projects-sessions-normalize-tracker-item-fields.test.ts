/**
 * Examples for normalizeTrackerItemFields: real unit, fixed clock, no mocks. accepted() records the
 * returned object as output; refused() records the thrown name, message and status as error.
 */
import { test } from 'vitest';
import { recordExampleCases } from '../support/recordExampleCases';
import { expect } from '../verificationExpect';
import { normalizeTrackerItemFields } from '../../src/utils/projects-sessions/normalizeTrackerItemFields';
import type {
	TrackerItemClock,
	TrackerItemInput
} from '../../src/utils/projects-sessions/normalizeTrackerItemFields.types';

const now = Date.parse('2026-11-22T02:30:00Z'); // 02:30 Lisbon, 21:30 New York
const base: TrackerItemClock = { node: 'mac-a', now };
const newYork: TrackerItemClock = { ...base, timeZone: 'America/New_York' };
const launch: TrackerItemClock = { ...base, launchNonce: 'n0nce1' };
const unitId = 'function.projects-sessions-normalize-tracker-item-fields';
const recorded = { unitId, symbol: 'normalizeTrackerItemFields', evidence: 'examples-cases' };

function accepted(name: string, input: TrackerItemInput, expected: unknown, clock = base) {
	const output = normalizeTrackerItemFields(input, clock);
	expect(output).toEqual(expected);
	return { name, input: { input, clock }, output };
}

function rejection(input: TrackerItemInput, clock = base) {
	try {
		normalizeTrackerItemFields(input, clock);
	} catch (caught) {
		const error = caught as Error & { status?: number };
		return { name: error.name, message: error.message, status: error.status };
	}
	throw new Error('expected a rejection');
}

function refused(name: string, input: TrackerItemInput, expected: unknown, clock = base) {
	const error = rejection(input, clock);
	expect(error).toEqual(expected);
	return { name, input: { input, clock }, error };
}

function bad(message: string) {
	return { name: 'Error', message, status: 400 };
}

test('Returns an empty object for empty input and skips omitted fields', () => {
	// prettier-ignore
	const cases = [
		accepted('empty input', {}, {}), accepted('omitted owner skipped', { owner: undefined, notes: 'x' }, { notes: 'x' }),
		accepted('input key order kept', { title: 'A', owner: 'b', due: '2026-12-01' }, { title: 'A', owner: 'b', due: '2026-12-01' })
	];
	expect('owner' in cases[1].output).toBe(false);
	expect(Object.keys(cases[2].output)).toEqual(['title', 'owner', 'due']);
	// prettier-ignore
	recordExampleCases({ ...recorded, state: 'returns-an-empty-object-for-empty-input-and-skips-omitted-fields', file: 'returns-an-empty-object-for-empty-input-and-skips-omitted-fields.json' }, cases);
});

test('Trims text fields and clears empty ones', () => {
	// prettier-ignore
	const cases = [
		accepted('trims text and clears blanks', { owner: '  sample-bot  ', notes: '', question: null, project: 42 }, { owner: 'sample-bot', notes: null, question: null, project: '42' }),
		accepted('falsy values become text', { agent: false, computer: 0, 'chase+': ' x ' }, { agent: 'false', computer: '0', 'chase+': 'x' }),
		accepted('object stringifies', { notes: { a: 1 } }, { notes: '[object Object]' }),
		accepted('array joins with commas', { notes: ['a', 'b'] }, { notes: 'a,b' })
	];
	// prettier-ignore
	recordExampleCases({ ...recorded, state: 'trims-text-fields-and-clears-empty-ones', file: 'trims-text-fields-and-clears-empty-ones.json' }, cases);
});

test('Stores flag fields as 1 or 0', () => {
	// prettier-ignore
	const cases = [
		accepted('truthy and falsy flag strings', { needs_daniel: true, resolved: 'false', deleted: '0', sensitive: 1, schedule_off: 'yes', adapter_closed: 0 }, { needs_daniel: 1, resolved: 0, deleted: 0, sensitive: 1, schedule_off: 1, adapter_closed: 0 }),
		accepted('empty list and no are truthy', { needs_daniel: '', resolved: null, deleted: false, sensitive: 'true', schedule_off: [], adapter_closed: 'no' }, { needs_daniel: 0, resolved: 0, deleted: 0, sensitive: 1, schedule_off: 1, adapter_closed: 1 })
	];
	// prettier-ignore
	recordExampleCases({ ...recorded, state: 'stores-flag-fields-as-1-or-0', file: 'stores-flag-fields-as-1-or-0.json' }, cases);
});

test('Normalizes kind, status, priority and title', () => {
	// prettier-ignore
	const cases = [
		accepted('kind, priority and title trimmed', { kind: 'plan', status: 'In Progress', priority: 'low', title: '  Ship the sample  ' }, { kind: 'plan', status: 'in_progress', priority: 'low', title: 'Ship the sample' }),
		accepted('dashed status', { status: 'in-progress' }, { status: 'in_progress' }), accepted('joined status', { status: 'INPROGRESS' }, { status: 'in_progress' }),
		accepted('done status lower-cased', { status: 'Done' }, { status: 'done' }), accepted('null title stringified', { title: null }, { title: 'null' })
	];
	// prettier-ignore
	recordExampleCases({ ...recorded, state: 'normalizes-kind-status-priority-and-title', file: 'normalizes-kind-status-priority-and-title.json' }, cases);
});

test('Resolves due days in the clock time zone', () => {
	// prettier-ignore
	const cases = [
		accepted('today in Lisbon', { due: 'today' }, { due: '2026-11-22' }), accepted('today in New York', { due: 'today' }, { due: '2026-11-21' }, newYork),
		accepted('tomorrow in New York', { due: 'tomorrow' }, { due: '2026-11-22' }, newYork), accepted('+3d in New York', { due: '+3d' }, { due: '2026-11-24' }, newYork),
		accepted('padded today', { due: ' today ' }, { due: '2026-11-22' }), accepted('ignored_until +1d', { ignored_until: '+1d' }, { ignored_until: '2026-11-23' })
	];
	// prettier-ignore
	recordExampleCases({ ...recorded, state: 'resolves-due-days-in-the-clock-time-zone', file: 'resolves-due-days-in-the-clock-time-zone.json' }, cases);
});

test('Keeps absolute due dates and clears empty ones', () => {
	// prettier-ignore
	const cases = [
		accepted('absolute day kept', { due: '2026-12-01' }, { due: '2026-12-01' }),
		accepted('offset time converted to ISO', { due: '2026-12-01T10:00:00+01:00' }, { due: '2026-12-01T09:00:00.000Z' }),
		accepted('none clears', { due: 'none' }, { due: null }), accepted('empty string clears', { due: '' }, { due: null }),
		accepted('null clears', { due: null }, { due: null }), accepted('impossible day shape kept', { due: '2026-13-45' }, { due: '2026-13-45' })
	];
	// prettier-ignore
	recordExampleCases({ ...recorded, state: 'keeps-absolute-due-dates-and-clears-empty-ones', file: 'keeps-absolute-due-dates-and-clears-empty-ones.json' }, cases);
});

test('Converts instants, callbacks, repos and recurrences', () => {
	// prettier-ignore
	const cases = [
		accepted('instants and empty values', { remind_at: '2026-12-01T10:00:00+01:00', parked_until: '2026-12-02', occurrence: null, missed: '' }, { remind_at: '2026-12-01T09:00:00.000Z', parked_until: '2026-12-02T00:00:00.000Z', occurrence: null, missed: null }),
		accepted('url callback, repo and cron', { callback: { url: 'https://hooks.example.com/tracker' }, repo: ' /home/sample/projects/demo ', every: '  0   9 * * 1-5 ' }, { callback: JSON.stringify({ url: 'https://hooks.example.com/tracker', node: 'mac-a' }), repo: '/home/sample/projects/demo', every: '0 9 * * 1-5' }),
		accepted('cmd callback on another node', { callback: { cmd: 'echo done', node: 'mac-b' }, repo: '~/projects/demo', every: '@daily', every_tz: 'America/New_York' }, { callback: JSON.stringify({ cmd: 'echo done', node: 'mac-b' }), repo: '~/projects/demo', every: '@daily', every_tz: 'America/New_York' }),
		accepted('url wins over cmd', { callback: { url: 'https://hooks.example.com/a', cmd: 'echo' } }, { callback: JSON.stringify({ url: 'https://hooks.example.com/a', node: 'mac-a' }) }),
		accepted('none and blanks clear', { callback: null, repo: '', every: 'none', every_tz: ' Asia/Tokyo ' }, { callback: null, repo: null, every: null, every_tz: 'Asia/Tokyo' })
	];
	// prettier-ignore
	recordExampleCases({ ...recorded, state: 'converts-instants-callbacks-repos-and-recurrences', file: 'converts-instants-callbacks-repos-and-recurrences.json' }, cases);
});

test('Builds launch tokens and stores results and ask fields', () => {
	const token = 'mac-a@2026-11-22T02:30:00.000Z#n0nce1';
	// prettier-ignore
	const cases = [
		accepted('true auto with launch nonce', { auto: true }, { auto: token }, launch), accepted('string 1 auto with launch nonce', { auto: '1' }, { auto: token }, launch),
		accepted('stored auto token kept', { auto: 'mac-b@2026-11-01T00:00:00.000Z#abc' }, { auto: 'mac-b@2026-11-01T00:00:00.000Z#abc' }),
		accepted('false auto and numeric result', { auto: false, last_result: 5 }, { auto: null, last_result: '5' }),
		accepted('object result as JSON', { last_result: { exit: 0, out: 'done' } }, { last_result: JSON.stringify({ exit: 0, out: 'done' }) }),
		accepted('options, confirm and answer', { options: [{ label: 'Ship', effect: 'merge', recommended: true }, { label: ' Wait ' }], confirm: 'deploy', answer_option: 2, attachments: '[]', attachment_docs: null }, { options: JSON.stringify([{ label: 'Ship', effect: 'merge', recommended: true }, { label: 'Wait', effect: '' }]), confirm: 'deploy', answer_option: '2', attachments: '[]', attachment_docs: null }),
		accepted('empty options and confirm none', { options: '', confirm: 'none', last_result: 'ok' }, { options: null, confirm: null, last_result: 'ok' })
	];
	// prettier-ignore
	recordExampleCases({ ...recorded, state: 'builds-launch-tokens-and-stores-results-and-ask-fields', file: 'builds-launch-tokens-and-stores-results-and-ask-fields.json' }, cases);
});

test('Rejects a bad kind, status, priority or title with status 400', () => {
	const kinds = bad('kind must be one of task, plan, goal, recurring, reminder');
	const statuses = bad('status must be open, in_progress, blocked, done or ignored');
	// prettier-ignore
	const cases = [
		refused('kind is case sensitive', { kind: 'Plan' }, kinds), refused('kind number', { kind: 3 }, kinds),
		refused('status closed', { status: 'closed' }, statuses), refused('status null', { status: null }, statuses),
		refused('priority is case sensitive', { priority: 'Urgent' }, bad('priority must be urgent, normal or low')),
		refused('blank title', { title: '   ' }, bad('title must not be empty'))
	];
	// prettier-ignore
	recordExampleCases({ ...recorded, state: 'rejects-a-bad-kind-status-priority-or-title-with-status-400', file: 'rejects-a-bad-kind-status-priority-or-title-with-status-400.json' }, cases);
});

test('Rejects bad dates, callbacks, repos, recurrences and unknown fields', () => {
	// prettier-ignore
	const cases = [
		refused('unreadable due phrase', { due: 'next week' }, bad('bad due date "next week" (use YYYY-MM-DD, ISO time, today, tomorrow or +Nd)')),
		refused('callback string', { callback: 'https://hooks.example.com' }, bad('callback must be {url} or {cmd}')),
		refused('callback without url or cmd', { callback: { cmd: '   ' } }, bad('callback must have url or cmd')),
		refused('callback ftp url', { callback: { url: 'ftp://files.example.com/x' } }, bad('callback url must be http(s)')),
		refused('relative repo', { repo: 'projects/demo' }, bad('repo must be an absolute path')),
		refused('cron with four fields', { every: '0 9 * *' }, bad('cron needs 5 fields (minute hour day-of-month month day-of-week), got "0 9 * *"')),
		refused('cron day never fires', { every: '0 0 31 2 *' }, bad('cron "?" never fires')),
		refused('unknown field after a valid one', { title: 'A', status: 'open', colour: 'blue' }, bad('unknown field "colour"'))
	];
	// prettier-ignore
	recordExampleCases({ ...recorded, state: 'rejects-bad-dates-callbacks-repos-recurrences-and-unknown-fields', file: 'rejects-bad-dates-callbacks-repos-recurrences-and-unknown-fields.json' }, cases);
});

test('Rejects a time zone, cron value and confirm kind it does not know', () => {
	const proto: TrackerItemInput = JSON.parse('{"__proto__": "x"}');
	// prettier-ignore
	const cases = [
		refused('unknown time zone', { every_tz: 'Mars/Base' }, bad('unknown time zone "Mars/Base"')),
		refused('minute out of range', { every: '61 * * * *' }, bad('minute 61 out of range 0-59')),
		refused('confirm delete', { confirm: 'delete' }, bad('confirm must be one of deploy, money, secret')),
		refused('one option only', { options: [{ label: 'A' }] }, bad('options need 2 to 4 choices')),
		refused('reserved Other option', { options: [{ label: 'A' }, { label: 'Other' }] }, bad('"Other" is always offered for a written answer; do not add it')),
		refused('untrimmed zone in every', { every: '0 9 * * *', every_tz: ' Asia/Tokyo ' }, bad('unknown time zone " Asia/Tokyo "')),
		refused('proto key', proto, bad('unknown field "__proto__"'))
	];
	// prettier-ignore
	recordExampleCases({ ...recorded, state: 'rejects-a-time-zone-cron-value-and-confirm-kind-it-does-not-know', file: 'rejects-a-time-zone-cron-value-and-confirm-kind-it-does-not-know.json' }, cases);
});

test('Throws a plain error for an unreadable instant or a missing launch nonce', () => {
	const soon = rejection({ remind_at: 'soon' });
	const nonce = rejection({ auto: true });
	expect([soon.name, soon.status]).toEqual(['RangeError', undefined]);
	const nonceError = ['TypeError', 'A Tracker launch nonce is required', undefined];
	expect([nonce.name, nonce.message, nonce.status]).toEqual(nonceError);
	// prettier-ignore
	recordExampleCases({ ...recorded, state: 'throws-a-plain-error-for-an-unreadable-instant-or-a-missing-launch-nonce', file: 'throws-a-plain-error-for-an-unreadable-instant-or-a-missing-launch-nonce.json' }, [
		{ name: 'unreadable remind_at', input: { input: { remind_at: 'soon' }, clock: base }, error: soon },
		{ name: 'auto without launch nonce', input: { input: { auto: true }, clock: base }, error: nonce }
	]);
});
