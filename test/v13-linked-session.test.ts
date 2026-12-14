import { describe, expect, test } from 'vitest';
import {
	buildProjectPartsUrl,
	createLinkedReadsSession,
	findLeakedSampleStrings,
	LIVE_REFRESH_INTERVAL_MS,
	liveFeedbackUnavailableResult,
	resolvePageDataMode,
	submitScopeSwitch,
	type LinkedBatchClient
} from '../packages/hub/src/lib/preview/v13LinkedSession';
import type { HomeOpenAsk, LinkedOpenAsks, LinkedRead } from '../packages/hub/src/lib/preview/v13LinkedReadsAdapter';

const ASK: HomeOpenAsk = {
	itemId: 'ask-1',
	agentId: 'agent-1',
	agentName: 'Builder',
	title: 'Approve ship',
	question: 'Ship wave 2?',
	options: [
		{ label: 'Approve', effect: 'Ships wave 2', recommended: true },
		{ label: 'Wait', effect: 'Holds' }
	],
	since: '2026-12-14T10:00:00.000Z'
};

function makeFakeBatchClient(overrides?: Partial<LinkedBatchClient>) {
	const calls: string[] = [];
	let closed = false;
	const ready = <T>(value: T): LinkedRead<T> => ({ state: 'ready', value, linked: 1, answered: 1 });
	const client: LinkedBatchClient = {
		openAsks: async () => {
			calls.push('openAsks');
			return ready<LinkedOpenAsks>({ asks: [ASK], total: 1, unreadable: 0, readAt: '2026-12-14T10:15:00.000Z' });
		},
		taskDetail: async (id) => {
			calls.push(`taskDetail:${id}`);
			return ready({ task: { card: { id, title: 'Real task' }, notes: [], ask: ASK }, readAt: '2026-12-14T10:15:00.000Z', changedAt: '2026-12-14T10:15:00.000Z' });
		},
		chiefMessages: async () => {
			calls.push('chiefMessages');
			return ready({ messages: [{ id: 'm1', text: 'Ready' }], readAt: '2026-12-14T10:15:00.000Z', changedAt: '2026-12-14T10:15:00.000Z', unreadable: 0 });
		},
		reminders: async () => {
			calls.push('reminders');
			return ready({ reminders: [{ itemId: 'r1', title: 'Standup' }], total: 1, readAt: '2026-12-14T10:15:00.000Z', changedAt: '2026-12-14T10:15:00.000Z', unreadable: 0 });
		},
		agents: async () => {
			calls.push('agents');
			return ready({ agents: [{ id: 'a1', name: 'Builder' }], total: 1, readAt: '2026-12-14T10:15:00.000Z', changedAt: '2026-12-14T10:15:00.000Z', unreadable: 0 });
		},
		plans: async () => {
			calls.push('plans');
			return ready({ plans: [{ id: 'p1', title: 'Wave 2 plan' }], total: 1, readAt: '2026-12-14T10:15:00.000Z', changedAt: '2026-12-14T10:15:00.000Z', unreadable: 0 });
		},
		send: async (msg) => {
			calls.push(`send:${String(msg.kind)}`);
			return { id: String(msg.id), status: 'sent' };
		},
		close: () => {
			closed = true;
			calls.push('close');
		},
		...overrides
	};
	return { client, calls, isClosed: () => closed };
}

describe('v13LinkedSession (Wave 2 rules & backend-endpoints section 6)', () => {
	test('rule (a): first read ok then later failure keeps last good data + quiet "Shown as of HH:MM" notice', async () => {
		let attempt = 0;
		const { client } = makeFakeBatchClient({
			reminders: async () => {
				attempt += 1;
				if (attempt === 1) {
					return { state: 'ready', linked: 1, answered: 1, value: { reminders: [{ itemId: 'r1', title: 'Real reminder' }], total: 1, readAt: '2026-12-14T10:15:00.000Z', changedAt: '2026-12-14T10:15:00.000Z', unreadable: 0 } };
				}
				return { state: 'tracker-unreadable' };
			}
		});
		const session = createLinkedReadsSession(client);
		const first = await session.readReminders();
		expect(first.status).toBe('ready');
		const second = await session.readReminders();
		expect(second.status).toBe('stale');
		expect(second.value?.reminders[0]?.title).toBe('Real reminder');
		expect(second.staleNotice).toMatch(/^Shown as of \d{2}:\d{2}\. Your Mac did not answer just now\.$/);
	});

	test('rule (b): hidden tab skips refresh; board refresh interval is slower than other reads', async () => {
		const { client, calls } = makeFakeBatchClient();
		const session = createLinkedReadsSession(client);
		const hidden = await session.refreshIfVisible('agents', () => client.agents(), () => false);
		expect(hidden.skipped).toBe(true);
		expect(calls).toEqual([]);
		const visible = await session.refreshIfVisible('agents', () => client.agents(), () => true);
		expect(visible.skipped).toBe(false);
		expect(calls).toEqual(['agents']);
		expect(LIVE_REFRESH_INTERVAL_MS.tasksBoard).toBeGreaterThan(LIVE_REFRESH_INTERVAL_MS.openAsks);
		expect(LIVE_REFRESH_INTERVAL_MS.tasksBoard).toBeGreaterThan(LIVE_REFRESH_INTERVAL_MS.reminders);
	});

	test('rule (c): sendAnswer runs openAsks() before send (even from TaskDetail without prior list read)', async () => {
		const { client, calls } = makeFakeBatchClient();
		const session = createLinkedReadsSession(client);
		await session.readTaskDetail('ask-1');
		const res = await session.sendAnswer(ASK, { optionIndex: 0 });
		expect(res.ok).toBe(true);
		expect(calls).toEqual(['taskDetail:ask-1', 'openAsks', 'send:answer']);
	});

	test('rule (d): signOut calls close() and forgets all cached data', async () => {
		const { client, isClosed } = makeFakeBatchClient();
		const session = createLinkedReadsSession(client);
		await session.readPlans();
		expect(session.getCached('plans')).not.toBeNull();
		session.signOut();
		expect(isClosed()).toBe(true);
		expect(session.getCached('plans')).toBeNull();
		const after = await session.readPlans();
		expect(after.status).toBe('error');
	});

	test('per-page live switch + zero-sample-strings gate', () => {
		const switched = new Set(['NeedsYouList', 'NeedsYouAnswer', 'Reminders']);
		expect(resolvePageDataMode('NeedsYouList', switched)).toBe('live-device');
		expect(resolvePageDataMode('Drafts', switched)).toBe('sample');
		expect(findLeakedSampleStrings('const title = "Reports Portal";', ['Reports Portal', 'Sam Example'])).toEqual(['Reports Portal']);
		expect(findLeakedSampleStrings('const title = live.title;', ['Reports Portal', 'Sam Example'])).toEqual([]);
	});

	test('backend-endpoints section 6: parts ?commit=<40-hex>, scope {action:"set-scope",scope} + error surfacing, live feedback never "sent"', async () => {
		expect(buildProjectPartsUrl('proj-1', 'pages', null)).toBeNull();
		expect(buildProjectPartsUrl('proj-1', 'pages', '4f9c2a1e')).toBeNull();
		const sha40 = 'a'.repeat(40);
		expect(buildProjectPartsUrl('proj-1', 'pages', sha40)).toBe(`/api/projects/proj-1/parts/pages?commit=${sha40}`);

		const bodies: string[] = [];
		const okFetch = (async (_u: RequestInfo | URL, init?: RequestInit) => {
			bodies.push(String(init?.body ?? ''));
			return new Response('{"ok":true}', { status: 200 });
		}) as typeof fetch;
		expect(await submitScopeSwitch(okFetch, 'personal')).toEqual({ ok: true });
		expect(JSON.parse(bodies[0])).toEqual({ action: 'set-scope', scope: 'personal' });

		const failFetch = (async () => new Response('{"error":"unavailable"}', { status: 503 })) as unknown as typeof fetch;
		const failed = await submitScopeSwitch(failFetch, 'work');
		expect(failed.ok).toBe(false);

		const fb = liveFeedbackUnavailableResult();
		expect(fb.ok).toBe(false);
		expect(fb.sent).toBe(false);
		expect(fb.message.toLowerCase()).not.toContain('feedback sent');
	});
});
