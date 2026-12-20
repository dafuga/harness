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
import type { ComputerProjectionRow } from '../../src/lib/factories/ComputersFactory.types';

const onlineRow: ComputerProjectionRow = {
	id: 'daniel-primary-mbp',
	project: 'harness',
	status: 'online',
	mode: 'active',
	revision: 4,
	online: true,
	lastSeenAt: 1797762855000,
	load: { cpu: 84.9, memory: 85, disk: 92 },
	activeAgents: 3,
	activeTests: 1,
	testSlots: { used: 1, limit: 2 },
	testParts: [{ id: 'hub-e2e', role: 'browser', status: 'running' }],
	timersOwned: ['watchdog-tick']
};

const offlineRow: ComputerProjectionRow = {
	...onlineRow,
	id: 'harbor-mbp-2',
	status: 'offline',
	online: false,
	lastSeenAt: 1797750000000,
	load: { cpu: 99, memory: 99, disk: 99 },
	testSlots: { used: 0, limit: null },
	testParts: [],
	timersOwned: []
};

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

function makeWireMock(seen: Array<{ url: string; method: string; body?: string }>): typeof fetch {
	return (async (input: RequestInfo | URL, init?: RequestInit) => {
		const url = String(input);
		seen.push({
			url,
			method: init?.method ?? 'GET',
			body: init?.body ? String(init.body) : undefined
		});
		if (url.startsWith('/api/computers?'))
			return new Response(JSON.stringify({ ok: true, computers: [onlineRow] }), { status: 200 });
		if (url === '/api/computers/daniel-primary-mbp/mode')
			return new Response(
				JSON.stringify({
					ok: true,
					computerId: 'daniel-primary-mbp',
					project: 'harness',
					mode: 'draining',
					previousMode: 'active',
					revision: 5,
					idempotentReplay: true,
					acceptedForDelivery: true,
					requestId: 'req-9'
				}),
				{ status: 200 }
			);
		return new Response(
			JSON.stringify({ ok: false, code: 'REVOKED_KEY', error: 'Key cancelled' }),
			{ status: 401 }
		);
	}) as typeof fetch;
}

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
