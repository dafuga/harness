import { DatabaseSync } from 'node:sqlite';
import { expect, test, vi } from 'vitest';
import { TrackerPersistenceService } from '../../../../src/services/projects-sessions/TrackerPersistenceService';
import { TrackerItemReadRepository } from '../../../../src/repositories/projects-sessions/TrackerItemReadRepository';
import { TrackerLocalApiService } from '../../../../src/services/projects-sessions/TrackerLocalApiService';
import { createHomeChatWriter } from '../../src/lib/development-tooling/desktop-initialization/tracker-overview-publisher/createHomeChatWriter';
import { composedMessage } from '../../../reports/src/components/projects-sessions/hub-home/hubHomeMessages';
import { readTrackerSources } from '../../../reports/src/lib/projects-sessions/project-overview/projectOverviewTracker';
import {
	buildHomeSnapshot,
	noProviders
} from '../../../reports/src/lib/projects-sessions/hub-home/homeTrackerProjection';

function localTracker(db: DatabaseSync) {
	const store = new TrackerPersistenceService(db, 'fixture');
	const turn = Promise.withResolvers<string>();
	const sendTurn = vi.fn(() => turn.promise);
	const api = new TrackerLocalApiService(store, new TrackerItemReadRepository(db), {
		chatAdapter: () => ({
			status: 'idle',
			conversationId: 'private',
			sendTurn,
			stop: vi.fn(),
			onDelta: () => () => {}
		})
	});
	const fetcher = (async (url: string, init?: RequestInit) => {
		const request = new Request(url, init);
		if (['/machines', '/runs'].includes(new URL(url).pathname)) return Response.json([]);
		return api.handle(request);
	}) as unknown as typeof fetch;
	return { fetcher, turn, sendTurn };
}

test.each(['chat', 'cos'])(
	'MOCK %s reaches the local registry once and projects its automatic reply',
	async (role) => {
		const db = new DatabaseSync(':memory:');
		try {
			const { fetcher, turn, sendTurn } = localTracker(db);
			const created = await fetcher('http://127.0.0.1:7701/chat-sessions', {
				method: 'POST',
				body: JSON.stringify({ role, provider: 'agy', model: 'fixture', effort: 'medium' })
			});
			expect(created.status).toBe(201);
			const { id } = (await created.json()) as { id: string };
			async function read() {
				const sources = await readTrackerSources(fetcher, 'linked');
				const home = buildHomeSnapshot(sources, noProviders, Date.now());
				return home.agents.find((agent) => agent.chatSessionId === id)!;
			}
			const input = composedMessage(await read(), 'Hello');
			const write = createHomeChatWriter(fetcher);
			const receipt = await write(input);
			expect(receipt.status).toBe('sent');
			expect(await write(input)).toEqual(receipt);
			expect(sendTurn).toHaveBeenCalledExactlyOnceWith('Hello');
			expect((await read()).messages).toMatchObject([
				{ status: 'working', messageId: receipt.messageId }
			]);
			turn.resolve('Hello from the fixture');
			await turn.promise;
			expect((await read()).messages).toMatchObject([
				{ status: 'replied' },
				{ replyTo: receipt.messageId, text: 'Hello from the fixture' }
			]);
		} finally {
			db.close();
		}
	}
);
