// @harness-uid u_r7qgepnoax
import type { NativeTrackerRequest } from './nativeTrackerCli.types';
import { readTrackerJsonFile } from './readTrackerJsonFile';

const text = { type: 'string' } as const;
const flag = { type: 'boolean' } as const;
const FIXTURE_LIMIT = 131_072;

export const nativeTrackerWatchOptions = {
	channel: text,
	account: text,
	thread: text,
	sender: text,
	subject: text,
	repo: text,
	issue: text,
	'slack-channel': text,
	'thread-ts': text,
	chat: text,
	state: text,
	fixture: text,
	unblock: flag,
	once: flag,
	persistent: flag
} as const;

export const nativeTrackerWatchUsage =
	'watch add <item> --channel <gmail|messenger|github|slack|telegram> [--account A] [--thread ID] ' +
	'[--sender S] [--subject S] [--repo OWNER/REPO] [--issue N] [--slack-channel C] [--thread-ts TS] ' +
	'[--chat ID] [--unblock|--no-unblock] [--once|--persistent] | ' +
	'watch list [<item>] [--channel C] [--state S] | ' +
	'watch accounts [--channel C] | ' +
	'watch remove <watch-id> | ' +
	'watch test-event <watch-id> --fixture <file>';

export function nativeTrackerWatchRequest(
	[action, target, ...rest]: string[],
	values: Record<string, string | boolean | undefined>
): NativeTrackerRequest {
	if (rest.length > 0) throw new TypeError(`usage: tracker ${nativeTrackerWatchUsage}`);
	if (action === 'list') return listRequest(target, values);
	if (action === 'accounts') {
		if (target) throw new TypeError(`usage: tracker ${nativeTrackerWatchUsage}`);
		return accountsRequest(values);
	}
	if (!target) throw new TypeError(`usage: tracker ${nativeTrackerWatchUsage}`);
	if (action === 'add') return addRequest(target, values);
	if (action === 'remove')
		return { method: 'DELETE', path: `/watches/${encodeURIComponent(target)}` };
	if (action === 'test-event') return testEventRequest(target, values);
	throw new TypeError(`usage: tracker ${nativeTrackerWatchUsage}`);
}

function accountsRequest(
	values: Record<string, string | boolean | undefined>
): NativeTrackerRequest {
	const params = new URLSearchParams();
	if (typeof values.channel === 'string') params.set('channel', values.channel);
	const suffix = params.toString();
	return { method: 'GET', path: suffix ? `/watches/accounts?${suffix}` : '/watches/accounts' };
}

function listRequest(
	itemId: string | undefined,
	values: Record<string, string | boolean | undefined>
): NativeTrackerRequest {
	const params = new URLSearchParams();
	if (itemId) params.set('item', itemId);
	if (typeof values.channel === 'string') params.set('channel', values.channel);
	if (typeof values.state === 'string') params.set('state', values.state);
	const suffix = params.toString();
	return { method: 'GET', path: suffix ? `/watches?${suffix}` : '/watches' };
}

function addRequest(
	itemId: string,
	values: Record<string, string | boolean | undefined>
): NativeTrackerRequest {
	if (typeof values.channel !== 'string' || !values.channel)
		throw new TypeError(`usage: tracker ${nativeTrackerWatchUsage}`);
	const criteria = buildCriteria(values);
	if (!Object.keys(criteria).length)
		throw new TypeError(
			'tracker watch add requires at least one match option (--thread, --sender, --subject, --repo, --slack-channel, --chat)'
		);
	const body: Record<string, unknown> = { itemId, channel: values.channel, criteria };
	if (typeof values.account === 'string') body.account = values.account;
	if (typeof values.unblock === 'boolean') body.unblockOnReply = values.unblock;
	if (values.once === true && values.persistent === true)
		throw new TypeError('tracker watch add takes either --once or --persistent, not both');
	if (values.persistent === true) body.oneShot = false;
	else if (values.once === true) body.oneShot = true;
	return { method: 'POST', path: '/watches', body };
}

function buildCriteria(
	values: Record<string, string | boolean | undefined>
): Record<string, unknown> {
	const criteria: Record<string, unknown> = {};
	const stringMap: ReadonlyArray<[string, string]> = [
		['thread', 'threadId'],
		['sender', 'sender'],
		['subject', 'subject'],
		['repo', 'repo'],
		['slack-channel', 'channelId'],
		['thread-ts', 'threadTs'],
		['chat', 'chatId']
	];
	for (const [flagName, key] of stringMap) {
		if (typeof values[flagName] === 'string' && values[flagName]) criteria[key] = values[flagName];
	}
	if (typeof values.issue === 'string' && values.issue) {
		const num = Number(values.issue);
		if (!Number.isSafeInteger(num) || num <= 0)
			throw new TypeError('--issue must be a positive integer');
		criteria.issueNumber = num;
	}
	return criteria;
}

function testEventRequest(
	watchId: string,
	values: Record<string, string | boolean | undefined>
): NativeTrackerRequest {
	if (typeof values.fixture !== 'string' || !values.fixture)
		throw new TypeError('usage: tracker watch test-event <watch-id> --fixture <file>');
	const parsed = readTrackerJsonFile(values.fixture, FIXTURE_LIMIT, 'watch fixture');
	if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))
		throw new TypeError('watch fixture must be a JSON object');
	return {
		method: 'POST',
		path: `/watches/${encodeURIComponent(watchId)}/test-event`,
		body: parsed as Readonly<Record<string, unknown>>
	};
}
