import { DatabaseSync } from 'node:sqlite';
import { expect, test, vi } from 'vitest';
import { TrackerItemReadRepository } from '../../../src/repositories/projects-sessions/TrackerItemReadRepository';
import { TrackerLocalApiService } from '../../../src/services/projects-sessions/TrackerLocalApiService';
import { TrackerPersistenceService } from '../../../src/services/projects-sessions/TrackerPersistenceService';
import { hubSessionMessages } from '../../../src/utils/projects-sessions/hubSessionMessages';
import { AgyChatSessionAdapter } from '../../../src/adapters/agents-providers/AgyChatSessionAdapter';
import {
	fixture,
	finish,
	id,
	thread,
	answer,
	complete,
	init,
	result
} from './structured-chat-session/fixture';

test.each(['claude', 'codex'] as const)(
	'MOCK Tracker POST /messages journals %s reply and conversation',
	async (provider) => {
		const { factory, row, first } = fixture(provider);
		const db = new DatabaseSync(':memory:');
		try {
			const store = new TrackerPersistenceService(db, 'mock');
			const items = new TrackerItemReadRepository(db);
			const api = new TrackerLocalApiService(store, items, { chatAdapter: factory.create });
			const post = async (path: string, body: object) =>
				api.handle(
					new Request('http://localhost/' + path, { method: 'POST', body: JSON.stringify(body) })
				);
			const created = await post('chat-sessions', row);
			expect(created.status).toBe(201);
			const session = await created.json();
			const sent = await post('messages', {
				id,
				target: { kind: 'chat', sessionId: session.id },
				text: 'hello'
			});
			expect(sent.status).toBe(201);
			const session_id = session.id;
			finish(
				first,
				provider === 'claude'
					? [
							{ ...init, session_id },
							{ ...result, session_id }
						]
					: [thread, answer, complete]
			);
			await vi.waitFor(() =>
				expect(hubSessionMessages(items.getStored(session.item_id).notes_log)).toMatchObject([
					{ status: 'acknowledged', replies: [{ text: 'ok' }] }
				])
			);
			expect(db.prepare('SELECT conversation_id FROM chat_sessions').get()).toMatchObject({
				conversation_id: provider === 'claude' ? session.id : id
			});
		} finally {
			db.close();
		}
	}
);
test.each(['agy', 'claude', 'codex'] as const)(
	'MOCK %s requires model agreement and fresh approval and quota',
	async (provider) => {
		const { factory, row, authorize, spawn, hold } = fixture(provider);
		expect(() =>
			factory.create({ ...row, model: provider === 'codex' ? 'opus' : 'sol' })
		).toThrow();
		const session = factory.create(row);
		if (provider === 'agy') expect(session).toBeInstanceOf(AgyChatSessionAdapter);
		authorize.mockReturnValue(false);
		await expect(session.sendTurn('hello')).rejects.toThrow();
		authorize.mockReturnValue(true);
		hold.mockReturnValue('exhausted');
		await expect(session.sendTurn('hello')).rejects.toThrow();
		expect(spawn).not.toHaveBeenCalled();
	}
);
