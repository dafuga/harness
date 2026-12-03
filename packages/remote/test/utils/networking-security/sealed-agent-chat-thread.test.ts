import { measureWorkload } from '../../../../../test/support/measureWorkload';
import { expect, test } from 'vitest';
import {
	openSealedAgentChatThread,
	sealedAgentChatThread
} from '../../../src/utils/networking-security/sealedAgentChatThread';
import {
	newScopeKeys,
	sealedScopeKeys
} from '../../../src/utils/networking-security/sealedScopeKeys';

test('summary routes by opaque id and rejects another revision or conversation', () =>
	measureWorkload(
		'remote.function.networking-security-sealed-agent-chat-thread',
		'sealed-summary-round-trip',
		async () => {
			const keys = await sealedScopeKeys(newScopeKeys());
			const info = { conversation: 'fixture', title: 'Fixture summary', project: 'Local test' };
			const thread = await sealedAgentChatThread(keys, info, 2);
			const other = await sealedAgentChatThread(keys, { ...info, conversation: 'other' }, 2);
			expect(await openSealedAgentChatThread(keys, thread)).toEqual(info);
			await expect(openSealedAgentChatThread(keys, { ...thread, revision: 1 })).rejects.toThrow(
				'routing'
			);
			await expect(
				openSealedAgentChatThread(keys, { ...thread, chatId: other.chatId })
			).rejects.toThrow('routing');
			await expect(sealedAgentChatThread(keys, info, 0)).rejects.toThrow('revision');
		}
	));
