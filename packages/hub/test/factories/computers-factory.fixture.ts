import type { ComputerProjectionRow } from '../../src/lib/factories/ComputersFactory.types';

export const onlineRow: ComputerProjectionRow = {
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

export const offlineRow: ComputerProjectionRow = {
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

export function makeWireMock(
	seen: Array<{ url: string; method: string; body?: string }>
): typeof fetch {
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
