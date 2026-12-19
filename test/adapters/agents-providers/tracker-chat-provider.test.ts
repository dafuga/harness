import { expect, test } from 'vitest';
import { AgyChatSessionAdapter } from '../../../src/adapters/agents-providers/AgyChatSessionAdapter';
import { fixture } from './structured-chat-session/fixture';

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
