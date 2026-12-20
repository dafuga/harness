import { createHomeChatWriter } from '../../../desktop/src/lib/development-tooling/desktop-initialization/tracker-overview-publisher/createHomeChatWriter';
import { createHomeReads } from '../../../desktop/src/lib/development-tooling/desktop-initialization/tracker-overview-publisher/createHomeReads';
import { LinkedReadsService } from '../../src/services/networking-security/LinkedReadsService';
import type { BrowserComputerService } from '../../src/services/networking-security/BrowserComputerService';
import type { BrowserApi } from '../../src/utils/browserApi';
import { DatabaseSync } from 'node:sqlite';
import { expect } from 'vitest';
import {
	buildHomeSnapshot,
	noProviders
} from '../../../reports/src/lib/projects-sessions/hub-home/homeTrackerProjection';
import { readTrackerSources } from '../../../reports/src/lib/projects-sessions/project-overview/projectOverviewTracker';
import { TrackerItemReadRepository } from '../../../../src/repositories/projects-sessions/TrackerItemReadRepository';
import { TrackerRunReadRepository } from '../../../../src/repositories/projects-sessions/TrackerRunReadRepository';
import { TrackerLocalApiService } from '../../../../src/services/projects-sessions/TrackerLocalApiService';
import { TrackerPersistenceService } from '../../../../src/services/projects-sessions/TrackerPersistenceService';

const now = Date.UTC(2026, 10, 25, 12);
export const options = [
	{ label: 'Ship it', effect: 'Merges the change.', recommended: true },
	{ label: 'Wait', effect: 'Holds until tomorrow.' }
];

/** A real Tracker API on an in-memory store, reached through the same fixed loopback URLs. */
export function liveTracker() {
	const database = new DatabaseSync(':memory:');
	const store = new TrackerPersistenceService(database, 'fixture-hub', { now: () => now });
	const items = new TrackerItemReadRepository(database);
	const api = new TrackerLocalApiService(store, items, {
		now: () => now,
		runs: new TrackerRunReadRepository(database, store.node)
	});
	const asked: string[] = [];
	const fetcher = (async (input: string | URL, init?: RequestInit) => {
		const { pathname, search } = new URL(String(input));
		asked.push(pathname + search);
		// The in-memory API has no machine list; the overview only needs it to be an empty list.
		if (String(input).endsWith('/machines')) return Response.json([]);
		return api.handle(new Request(String(input), init));
	}) as typeof fetch;
	const post = (path: string, body: object) =>
		api.handle(
			new Request(`http://127.0.0.1:7701${path}`, { method: 'POST', body: JSON.stringify(body) })
		);
	return { store, fetcher, asked, post, items, close: () => database.close() };
}

export async function askedAgent(tracker: ReturnType<typeof liveTracker>, confirm?: string) {
	tracker.store.appendLocal({
		itemId: 'asked1',
		fields: { title: 'Synthetic release', agent: 'Synthetic agent', status: 'open' }
	});
	const flag = await tracker.post('/items/asked1/flag', {
		question: 'Ship the synthetic release?',
		options,
		...(confirm && { confirm })
	});
	expect(flag.status).toBe(200);
	const sources = await readTrackerSources(tracker.fetcher, true);
	return buildHomeSnapshot(sources, noProviders, now);
}

/** The page's client and the Mac's own handlers, with JSON between them as on the wire. */
export function linkedPage(fetcher: typeof fetch) {
	const reads = createHomeReads(fetcher);
	const write = createHomeChatWriter(fetcher);
	const wire = (value: unknown) => JSON.parse(JSON.stringify(value));
	const link = {
		request: async (_host: string, method: keyof typeof reads, input: Record<string, unknown>) =>
			wire(await reads[method](wire(input))),
		chat: async (message: object) => wire(await write(wire(message), 'web')),
		close: () => undefined
	} as unknown as BrowserComputerService;
	const api = {
		get: async () => ({ computers: [{ hostId: 'a'.repeat(64), name: 'Mac', online: true }] })
	} as unknown as BrowserApi;
	return new LinkedReadsService(api, 'actor', () => link);
}

export const artwork = {
	title: 'Check artwork',
	agent: 'harness',
	kind: 'task',
	owner: 'Daniel',
	status: 'open'
} as const;

export const createWorkTask = () => ({
	id: crypto.randomUUID(),
	kind: 'task-create',
	agentId: 'cos',
	itemId: 'new:work',
	project: 'harness',
	question: null,
	text: 'Audit package dependencies'
});
