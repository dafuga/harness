import { measureWorkload } from '../../../../../test/support/measureWorkload';
import { expect, test } from 'vitest';
import { fromBase64Url, toBase64Url } from '../../../src/utils/networking-security/remoteBytes';
import {
	openSealedAgentChat,
	sealedAgentChat,
	sealedAgentChatId
} from '../../../src/utils/networking-security/sealedAgentChat';
import {
	newScopeKeys,
	sealedScopeKeys
} from '../../../src/utils/networking-security/sealedScopeKeys';

import type { AgentChatMessage } from '../../../src/utils/networking-security/sealedAgentChat.types';

const message = {
	messageId: 'reply-1',
	at: 1_795_973_000_000,
	content: {
		kind: 'question',
		text: 'Synthetic Canary: Where next?',
		choices: [
			{ id: 'first', label: 'First option' },
			{ id: 'second', label: 'Second option' }
		]
	} as const
};

async function fixture() {
	const raw = newScopeKeys();
	const keys = await sealedScopeKeys(raw);
	return { keys, raw, chatId: await sealedAgentChatId(keys, 'fr2hsg') };
}

test('a Daniel-facing question retains only its allowed fields and stays opaque in transit', () =>
	measureWorkload(
		'remote.function.networking-security-sealed-agent-chat',
		'sealed-question-round-trip',
		async () => {
			const { keys, chatId } = await fixture();
			const choices = message.content.choices.map((choice) => ({
				...choice,
				hidden: 'tool details'
			}));
			const value = {
				...message,
				content: { ...message.content, choices, internal: 'tool details' }
			};
			const wire = await sealedAgentChat(keys, chatId, value);
			const bytes = fromBase64Url(wire.envelope);
			expect(JSON.stringify(wire)).not.toContain('fr2hsg');
			expect(new TextDecoder().decode(bytes)).not.toMatch(
				/Synthetic Canary|First option|tool details/
			);
			expect(await openSealedAgentChat(keys, chatId, wire)).toEqual(message);
		}
	));

test('retries and epoch rotations retain opaque chat and message ids', async () => {
	const { keys, raw, chatId } = await fixture();
	const next = await sealedScopeKeys(newScopeKeys(raw));
	const value = { ...message, content: { kind: 'agent', text: 'Finished the change.' } as const };
	const first = await sealedAgentChat(keys, chatId, value);
	const retry = await sealedAgentChat(keys, chatId, value);
	const rotated = await sealedAgentChat(next, chatId, value);
	expect(await sealedAgentChatId(next, 'fr2hsg')).toBe(chatId);
	expect(first.id).toBe(retry.id);
	expect(first.id).toBe(rotated.id);
	expect(first.envelope).not.toBe(retry.envelope);
	await expect(openSealedAgentChat(keys, chatId, rotated)).rejects.toThrow();
});

test('opening refuses a transplanted record, changed id, altered ciphertext, and other scope', async () => {
	const { keys, chatId } = await fixture();
	const otherChat = await sealedAgentChatId(keys, 'some-other-chat');
	const wire = await sealedAgentChat(keys, chatId, {
		...message,
		content: { kind: 'you', text: 'Please carry on.' }
	});
	const bytes = fromBase64Url(wire.envelope);
	bytes[bytes.length - 1]! ^= 1;
	await expect(
		openSealedAgentChat(keys, otherChat, { ...wire, chatId: otherChat })
	).rejects.toThrow('does not match');
	await expect(openSealedAgentChat(keys, chatId, { ...wire, id: otherChat })).rejects.toThrow(
		'id does not match'
	);
	await expect(
		openSealedAgentChat(keys, chatId, { ...wire, envelope: toBase64Url(bytes) })
	).rejects.toThrow('authentication');
	const otherKeys = await sealedScopeKeys(newScopeKeys());
	await expect(openSealedAgentChat(otherKeys, chatId, wire)).rejects.toThrow('other scope');
});

test('sealing refuses oversize text and malformed work counts and choices', async () => {
	const { keys, chatId } = await fixture();
	const values: AgentChatMessage['content'][] = [
		{ kind: 'agent', text: 'a'.repeat(4_001) },
		{ kind: 'work', durationMs: 900, reads: -2, edits: 0, commands: 1, searches: 0 },
		{
			kind: 'question',
			text: 'Continue?',
			choices: [
				{ id: 'duplicate', label: 'Yes' },
				{ id: 'duplicate', label: 'No' }
			]
		}
	];
	for (const content of values) {
		await expect(sealedAgentChat(keys, chatId, { ...message, content })).rejects.toThrow(
			'Chat message is invalid'
		);
	}
});
