import { test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import type { OwnerHomeSnapshot } from '../../packages/reports/src/lib/projects-sessions/hub-home/hubHome.types';
import type { BrowserApi } from '../../packages/hub/src/utils/browserApi';
import {
	homeOutgoing,
	homeSnapshot,
	readHome
} from '../../packages/hub/src/components/projects-sessions/hubHomeClient';

const snapshot: OwnerHomeSnapshot = {
	overview: { status: 'unavailable' },
	agents: [],
	plans: [],
	scheduled: [],
	providers: { routines: null, quota: null }
};

function browserApi(get: ReturnType<typeof vi.fn>, send: ReturnType<typeof vi.fn>): BrowserApi {
	return {
		get,
		send,
		media: vi.fn(),
		bytes: vi.fn()
	};
}

test('Returns the granted Home read from the browser API', async () => {
	const result = { granted: true, snapshot };
	const get = vi.fn().mockResolvedValue(result);
	const api = browserApi(get, vi.fn());
	const actual = await readHome(api);
	const actualSnapshot = homeSnapshot(result);

	expect(actual).toBe(result);
	expect(get).toHaveBeenCalledWith('/api/hub-home');
	expect(actualSnapshot).toBe(snapshot);
	recordExampleCases(
		{
			unitId: 'hub.function.projects-sessions-hub-home-client',
			symbol: 'readHome',
			state: 'returns-the-granted-home-read-from-the-browser-api',
			evidence: 'examples-cases',
			file: 'returns-the-granted-home-read-from-the-browser-api.json'
		},
		[{ name: 'granted owner projection', input: { path: '/api/hub-home' }, output: actual }]
	);
	recordExampleCases(
		{
			unitId: 'hub.function.projects-sessions-hub-home-client',
			symbol: 'homeSnapshot',
			state: 'returns-the-granted-home-read-from-the-browser-api',
			evidence: 'examples-cases',
			file: 'returns-the-granted-home-read-from-the-browser-api.json'
		},
		[{ name: 'granted result exposes its snapshot', input: { result }, output: actualSnapshot }]
	);
});

test('Turns a failed request into a transient refusal', async () => {
	const get = vi.fn().mockRejectedValue(new Error('offline'));
	const actual = await readHome(browserApi(get, vi.fn()));
	const loadingSnapshot = homeSnapshot(null);
	const refusedSnapshot = homeSnapshot({ granted: false, snapshot });

	expect(actual).toEqual({ granted: false, snapshot: null, transient: true });
	expect(loadingSnapshot).toBeNull();
	expect(refusedSnapshot).toBeNull();
	recordExampleCases(
		{
			unitId: 'hub.function.projects-sessions-hub-home-client',
			symbol: 'readHome',
			state: 'turns-a-failed-request-into-a-transient-refusal',
			evidence: 'examples-cases',
			file: 'turns-a-failed-request-into-a-transient-refusal.json'
		},
		[
			{
				name: 'request rejects while offline',
				input: { path: '/api/hub-home', error: 'offline' },
				output: actual
			}
		]
	);
	recordExampleCases(
		{
			unitId: 'hub.function.projects-sessions-hub-home-client',
			symbol: 'homeSnapshot',
			state: 'turns-a-failed-request-into-a-transient-refusal',
			evidence: 'examples-cases',
			file: 'turns-a-failed-request-into-a-transient-refusal.json'
		},
		[
			{
				name: 'loading result exposes no snapshot',
				input: { result: null },
				output: loadingSnapshot
			},
			{
				name: 'refused result exposes no snapshot',
				input: { result: { granted: false, snapshot } },
				output: refusedSnapshot
			}
		]
	);
});

test('Routes outgoing draft reads and writes to one path', async () => {
	const drafts = { drafts: [] };
	const saved = { ok: true };
	const get = vi.fn().mockResolvedValue(drafts);
	const send = vi.fn().mockResolvedValue(saved);
	const api = browserApi(get, send);
	const source = homeOutgoing(api);
	const action = { action: 'discard', id: 'draft-1', revision: 2 } as const;
	const actualDrafts = await source.read();
	const actualSaved = await source.write(action);

	expect(actualDrafts).toEqual(drafts);
	expect(actualSaved).toEqual(saved);
	expect(get).toHaveBeenCalledWith('/api/outgoing-drafts');
	expect(send).toHaveBeenCalledWith('POST', '/api/outgoing-drafts', action);
	recordExampleCases(
		{
			unitId: 'hub.function.projects-sessions-hub-home-client',
			symbol: 'readHome',
			state: 'routes-outgoing-draft-reads-and-writes-to-one-path',
			evidence: 'examples-cases',
			file: 'routes-outgoing-draft-reads-and-writes-to-one-path.json'
		},
		[
			{
				name: 'read outgoing drafts',
				input: { path: '/api/outgoing-drafts' },
				output: actualDrafts
			},
			{
				name: 'write discard action',
				input: { method: 'POST', path: '/api/outgoing-drafts', action },
				output: actualSaved
			}
		]
	);
	recordExampleCases(
		{
			unitId: 'hub.function.projects-sessions-hub-home-client',
			symbol: 'homeOutgoing',
			state: 'routes-outgoing-draft-reads-and-writes-to-one-path',
			evidence: 'examples-cases',
			file: 'routes-outgoing-draft-reads-and-writes-to-one-path.json'
		},
		[
			{ name: 'outgoing read result', input: { operation: 'read' }, output: actualDrafts },
			{ name: 'outgoing write result', input: { operation: 'write', action }, output: actualSaved }
		]
	);
});
