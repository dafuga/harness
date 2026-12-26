import { expect, test } from 'vitest';
import {
	LOAD_WARNING_THRESHOLD,
	actionLabel,
	assembleComputerCards,
	countByStatus,
	determineAvailability,
	fetchComputers,
	fromHomeComputers,
	isAuthDenied,
	isGatewayUnavailable,
	plainComputerError,
	prepareControlIntent,
	projectWhatRuns,
	sendComputerModeIntent,
	summarizeComputers
} from '../../src/lib/factories/ComputersFactory';
import {
	cardSubtitle,
	computerRunRows,
	diskDetailLine,
	formatLastSeen,
	memoryDetailLine
} from '../../src/built/pages/HubComputersPage.examples';
import { makeWireMock, offlineRow, onlineRow } from './computers-factory.fixture';

test('threshold is 85% and offline rows never expose stale load readings', () => {
	expect(LOAD_WARNING_THRESHOLD).toBe(85);
	const cards = assembleComputerCards([
		onlineRow,
		{
			...onlineRow,
			id: 'dcnuc3',
			status: 'draining',
			mode: 'draining',
			load: { cpu: Number.NaN, memory: null, disk: 40 }
		},
		{ ...onlineRow, id: 'grok-box', status: 'paused', mode: 'paused' },
		offlineRow
	]);
	expect(cards[0].warningMetrics).toEqual(['memory', 'disk']);
	expect(cards[0].availableActions).toEqual(['drain', 'pause']);
	expect(cards[0].takesWork).toBe(true);
	expect(cards[1].load).toEqual({ cpu: null, memory: null, disk: 40 });
	expect(cards[1].statusLabel).toBe('Draining, 4 left');
	expect(cards[1].availableActions).toEqual(['resume', 'pause']);
	expect(actionLabel('pause', 'draining')).toBe('Pause now');
	expect(actionLabel('pause', 'online')).toBe('Pause');
	expect(actionLabel('resume', 'paused')).toBe('Resume');
	expect(actionLabel('drain', 'online')).toBe('Drain');
	expect(cards[2].availableActions).toEqual(['resume']);
	expect(cards[2].takesWork).toBe(false);
	expect(cards[3].load).toEqual({ cpu: null, memory: null, disk: null });
	expect(cards[3].warningMetrics).toEqual([]);
	expect(cards[3].availableActions).toEqual([]);
	expect(cards[3].lastSeenAt).toBe(1797750000000);
	expect(countByStatus(cards)).toEqual({ online: 1, draining: 1, paused: 1, offline: 1 });
	expect(summarizeComputers(cards)).toBe('3 online · 1 offline · 3 of 6 test slots in use');
	expect(determineAvailability(offlineRow).status).toBe('offline');
	expect(projectWhatRuns(onlineRow).testSlotsLabel).toBe('1 / 2');
	expect(projectWhatRuns(offlineRow).testSlotsLabel).toBe('0');
	const native = fromHomeComputers(
		[
			{ name: 'm1', status: 'busy', testRunnerCount: 1, agentCount: 2, resources: { cores: 8 } },
			{ name: 'm2', status: 'offline', utilization: { actual: { cpu: 99, ram: 99 } } }
		],
		'2026-12-20T14:00:00Z'
	);
	expect(native[0].canControl).toBe(false);
	expect(native[1].load).toEqual({ cpu: null, memory: null, disk: null });
	expect(summarizeComputers(native)).toBe('1 online · 1 offline · 1 test running');
});

test('assembleComputerCards passes through seen label and run-row detail/end labels', () => {
	const [card] = assembleComputerCards([
		{
			...onlineRow,
			seenLabel: 'Seen just now',
			sessions: [
				{
					key: 'des',
					title: 'Hub Designer',
					detail: 'Prototype of every Hub page',
					end: 'Opus 5.5'
				}
			],
			testParts: [
				{
					id: 'Every Hub page, three sizes',
					detail: 'Owns Tasks, Projects, Task card',
					end: '6 min'
				}
			]
		}
	]);
	expect(computerRunRows(card)).toMatchObject([
		{ title: 'Hub Designer', sub: 'Prototype of every Hub page', end: 'Opus 5.5' },
		{ title: '2 agents' },
		{ title: 'Every Hub page, three sizes', sub: 'Owns Tasks, Projects, Task card', end: '6 min' }
	]);
	expect(card.seenLabel).toBe('Seen just now');
	expect(card.workload.sessions[0]).toMatchObject({
		detail: 'Prototype of every Hub page',
		end: 'Opus 5.5'
	});
	expect(card.workload.testParts[0]).toMatchObject({
		detail: 'Owns Tasks, Projects, Task card',
		end: '6 min'
	});
	const [off] = assembleComputerCards([{ ...offlineRow, seenLabel: 'Last seen yesterday 22:14' }]);
	expect(off.seenLabel).toBe('Last seen yesterday 22:14');
	expect(off.load).toEqual({ cpu: null, memory: null, disk: null });
	expect(off.loadDetails).toBeUndefined();
});

test('computer cards distinguish a sighting from a snapshot and purpose from project scope', () => {
	const now = new Date(2026, 0, 1, 10).getTime();
	expect(formatLastSeen(now, now)).toBe('Seen just now');
	expect(formatLastSeen(now - 20000, now)).toBe('Seen 20 seconds ago');
	expect(formatLastSeen(new Date(2025, 11, 31, 22, 14).getTime(), now)).toBe(
		'Last seen yesterday 22:14'
	);
	expect(formatLastSeen(null, now)).toBe('Last seen not recorded');
	const [card] = assembleComputerCards([
		{ ...onlineRow, description: 'Builds', seenLabel: 'Seen just now' }
	]);
	expect(cardSubtitle(card)).toBe('Builds · Seen just now');
	expect(cardSubtitle({ ...card, description: null })).toBe('Seen just now');
	const [busy, offline] = fromHomeComputers(
		[
			{
				name: 'A',
				status: 'busy',
				agentCount: 1,
				testRunnerCount: 2,
				resources: { ramAvailableMB: 1024, ramTotalMB: 4096, diskFreeGB: 0 }
			},
			{ name: 'B', status: 'offline' }
		],
		new Date(now).toISOString()
	);
	expect(computerRunRows(busy).map((row) => row.title)).toEqual(['1 agent', '2 tests']);
	expect(memoryDetailLine(busy)).toBe('3 of 4 GB');
	expect(diskDetailLine(busy)).toBe('0 GB free');
	expect(offline.lastSeenAt).toBeNull();
});

test('prepareControlIntent validates project scope and state availability', () => {
	const [online, offline] = assembleComputerCards([onlineRow, offlineRow]);
	expect(prepareControlIntent(online, 'drain', 'req-1')).toEqual({
		ok: true,
		intent: {
			computerId: 'daniel-primary-mbp',
			project: 'harness',
			mode: 'drain',
			revision: 4,
			requestId: 'req-1'
		}
	});
	expect(prepareControlIntent(offline, 'pause', 'req-2')).toMatchObject({
		ok: false,
		code: 'INVALID_REQUEST'
	});
	expect(prepareControlIntent({ ...online, project: null }, 'pause', 'req-3')).toMatchObject({
		ok: false,
		code: 'UNAUTHORIZED'
	});
});

test('fetchComputers and sendComputerModeIntent match PR #2614 wire contracts without live IO', async () => {
	const seen: Array<{ url: string; method: string; body?: string }> = [];
	const mockFetch = makeWireMock(seen);

	const list = await fetchComputers({ fetcher: mockFetch }, 'harness');
	expect(list.ok).toBe(true);
	expect(list.computers).toHaveLength(1);
	expect(seen[0].url).toBe('/api/computers?project=harness');

	const modeReply = await sendComputerModeIntent(
		{
			computerId: 'daniel-primary-mbp',
			project: 'harness',
			mode: 'drain',
			revision: 4,
			requestId: 'req-9'
		},
		{ fetcher: mockFetch }
	);
	expect(modeReply).toMatchObject({
		ok: true,
		mode: 'draining',
		revision: 5,
		idempotentReplay: true
	});
	expect(JSON.parse(seen[1].body!)).toEqual({
		mode: 'drain',
		project: 'harness',
		revision: 4,
		requestId: 'req-9'
	});

	const denied = await fetchComputers({ fetcher: mockFetch });
	expect(denied).toMatchObject({ ok: false, error: { code: 'REVOKED_KEY', status: 401 } });
});

test('fetchComputers separates unauthorized, forbidden and missing gateway without raw codes', async () => {
	const reply = (status: number, body: Record<string, unknown>) =>
		fetchComputers({
			fetcher: (async () => new Response(JSON.stringify(body), { status })) as typeof fetch
		});
	const offline = { ok: false, error: { code: 'COMPUTER_OFFLINE', message: 'offline' } };
	const nested = await reply(200, offline);
	expect(plainComputerError(nested.error)).toBe('Could not reach the computers service.');
	expect(isGatewayUnavailable(nested.error)).toBe(false);
	expect(isGatewayUnavailable((await reply(503, offline)).error)).toBe(true);
	expect(isAuthDenied((await reply(401, offline)).error)).toBe(true);
	expect(isAuthDenied((await reply(403, offline)).error)).toBe(true);
	const unauth = await reply(401, { ok: false, code: 'UNAUTHORIZED', error: 'Auth required' });
	const forbid = await reply(403, { ok: false, code: 'UNAUTHORIZED', error: 'Owner required' });
	const noGw = await reply(503, { ok: false, code: 'COMPUTER_OFFLINE', error: 'No gateway' });
	expect([isAuthDenied(unauth.error), isGatewayUnavailable(unauth.error)]).toEqual([true, false]);
	expect([isAuthDenied(forbid.error), isGatewayUnavailable(forbid.error)]).toEqual([true, false]);
	expect([isAuthDenied(noGw.error), isGatewayUnavailable(noGw.error)]).toEqual([false, true]);
	expect(plainComputerError(unauth.error)).toBe('Sign in to view computers.');
	expect(plainComputerError(forbid.error)).toBe('Only the workspace owner can view computers.');
	expect(plainComputerError({ code: 'PAUSE_NOT_DELIVERED', status: 503 })).not.toContain(
		'PAUSE_NOT_DELIVERED'
	);
});

test('sendComputerModeIntent surfaces conflicts and delivery failures cleanly', async () => {
	const conflictFetch = (async () =>
		new Response(
			JSON.stringify({
				ok: false,
				code: 'REVISION_CONFLICT',
				error: 'Stale revision',
				mode: 'paused',
				revision: 9
			}),
			{ status: 409 }
		)) as typeof fetch;
	const conflict = await sendComputerModeIntent(
		{ computerId: 'dcnuc3', project: 'harness', mode: 'resume', revision: 4, requestId: 'r-c' },
		{ fetcher: conflictFetch }
	);
	expect(conflict).toEqual({
		ok: false,
		status: 409,
		code: 'REVISION_CONFLICT',
		error: 'Stale revision',
		mode: 'paused',
		revision: 9
	});
	const offlineFetch = (async () => {
		throw new Error('network down');
	}) as typeof fetch;
	const deliveryFail = await sendComputerModeIntent(
		{ computerId: 'dcnuc3', project: 'harness', mode: 'pause', revision: 9, requestId: 'r-d' },
		{ fetcher: offlineFetch }
	);
	expect(deliveryFail).toMatchObject({ ok: false, code: 'PAUSE_NOT_DELIVERED' });
	expect((await fetchComputers({ fetcher: offlineFetch })).error?.code).toBe('COMPUTER_OFFLINE');
});
