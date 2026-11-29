import { DatabaseSync } from 'node:sqlite';
import { expect, onTestFinished, test, vi } from 'vitest';
import {
	sendTrackerAgentChannelDraft,
	trackerAgentChannelDraft
} from '../../../src/services/agents-providers/agent-channel-host-service/trackerAgentChannelDraft';
import { TrackerOutgoingDraftService } from '../../../src/services/projects-sessions/TrackerOutgoingDraftService';
import { TrackerPersistenceService } from '../../../src/services/projects-sessions/TrackerPersistenceService';
import type { PlatformAdapter } from '../../../src/core/agents-providers/platformAdapter.types';
import { AgentChannelRepository } from '../../../src/repositories/agents-providers/AgentChannelRepository';
import { AgentChannelHostService } from '../../../src/services/agents-providers/AgentChannelHostService';
import type { AgentChannelHostOptions } from '../../../src/services/agents-providers/AgentChannelHostService.types';
import type {
	AgentChannelBinding,
	AgentChannelOptions
} from '../../../src/services/agents-providers/AgentChannelService.types';

const source = { platform: 'telegram', installationId: 'fixture' } as const;
const event = {
	id: '1',
	channelId: '-10000667',
	senderId: '12',
	messageId: '56',
	threadId: '54',
	text: 'Can you check the release notes?'
};
const binding: AgentChannelBinding = {
	...source,
	id: 'home',
	revision: 1,
	channelId: event.channelId,
	agentId: 'release-reviewer',
	account: 'Harness bot',
	senderIds: [event.senderId],
	replyMode: 'review'
};

function fixture(settings: Partial<AgentChannelBinding> = {}) {
	const database = new DatabaseSync(':memory:');
	onTestFinished(() => database.close());
	const repository = new AgentChannelRepository(database);
	const send = vi.fn<PlatformAdapter['send']>(async () => {
		throw new Error('Synthetic response lost');
	});
	const adapter: PlatformAdapter = {
		identity: async () => ({ workspaceId: 'fixture', botId: '1', botUserId: '1' }),
		send,
		subscribe: async (receive, signal) => {
			await receive(event, signal);
			await receive(event, signal);
		}
	};
	const log = vi.fn();
	const live = vi.fn(() => {
		throw new Error('Live transport and model must not be constructed');
	});
	const answer = vi.fn<AgentChannelOptions['answer']>(async () => 'The release notes are ready.');
	const itemId = 'item123456';
	const store = new TrackerPersistenceService(database, 'hub');
	store.appendLocal({ itemId, fields: { title: 'Agent channel fixture' } });
	const findBinding = vi.fn(async () => ({ ...binding, ...settings }));
	const drafts = new TrackerOutgoingDraftService(store, {
		channelReplySender: sendTrackerAgentChannelDraft({ adapter: () => adapter, findBinding })
	});
	const publishDraft = vi.fn(trackerAgentChannelDraft(drafts, async () => itemId));
	const options: AgentChannelHostOptions = {
		mock: '1',
		environment: 'development',
		repository,
		now: () => 100,
		log,
		findBinding,
		live,
		fixtures: () => ({ sources: [source], answer, publishDraft, adapter: () => adapter })
	};
	return { options, repository, log, live, answer, send, publishDraft, drafts, findBinding };
}

test('uses the mock worker through a single editable Tracker draft and approved delivery', async () => {
	const fixtureRun = fixture();
	const host = new AgentChannelHostService(fixtureRun.options);
	const signal = new AbortController().signal;
	await host.subscribe(source, signal);
	expect(fixtureRun.answer).not.toHaveBeenCalled();
	await expect(host.processNext(signal)).resolves.toBe(true);
	await expect(host.processNext(signal)).resolves.toBe(false);
	expect(fixtureRun.publishDraft).toHaveBeenCalledExactlyOnceWith(
		expect.objectContaining({
			draftId: expect.stringMatching(/^[a-f0-9-]{36}$/u),
			originMessageId: event.messageId,
			message: expect.objectContaining({
				to: [event.channelId],
				thread: { id: '54', label: 'Channel reply' }
			})
		})
	);
	expect(fixtureRun.send).not.toHaveBeenCalled();
	const owner = { kind: 'owner', by: 'Daniel' } as const;
	const [draft] = fixtureRun.drafts.list(owner);
	const revision = { id: draft.id, revision: draft.revision };
	const edit = { to: [event.channelId], cc: [], body: 'Reviewed release notes.' };
	expect(() => fixtureRun.drafts.edit(revision, { ...edit, to: ['-999'] }, owner)).toThrow(
		'destination is fixed'
	);
	const edited = fixtureRun.drafts.edit(revision, edit, owner);
	fixtureRun.send.mockResolvedValueOnce({
		status: 'sent',
		requestId: 'fixture',
		auditRecorded: true,
		receipt: { channelId: event.channelId, messageId: '1' }
	});
	await expect(
		fixtureRun.drafts.send({ id: draft.id, revision: edited.revision }, owner)
	).resolves.toMatchObject({ status: 'sent' });
	expect(fixtureRun.send).toHaveBeenCalledExactlyOnceWith({
		channelId: event.channelId,
		threadId: event.threadId,
		replyToMessageId: event.messageId,
		text: 'Reviewed release notes.'
	});

	expect(fixtureRun.live).not.toHaveBeenCalled();
	expect(fixtureRun.log).toHaveBeenCalledWith('MOCK agent channels');
});

test('makes one scoped auto-reply attempt and retains the unknown delivery after redelivery', async () => {
	const fixtureRun = fixture({ replyMode: 'auto' });
	const host = new AgentChannelHostService(fixtureRun.options);
	const signal = new AbortController().signal;
	await host.subscribe(source, signal);
	await host.processNext(signal);
	const turn = fixtureRun.answer.mock.calls[0]?.[0] as { id: string };
	expect(fixtureRun.repository.delivery(turn.id)).toBe('unconfirmed');
	await host.subscribe(source, signal);
	await expect(host.processNext(signal)).resolves.toBe(false);
	expect(fixtureRun.publishDraft).not.toHaveBeenCalled();
	expect(fixtureRun.send).toHaveBeenCalledExactlyOnceWith({
		channelId: event.channelId,
		threadId: event.threadId,
		replyToMessageId: event.messageId,
		text: 'The release notes are ready.'
	});
});

test('rejects mock in production before constructing either set of ports', () => {
	const fixtureRun = fixture();
	const fixtures = vi.fn(fixtureRun.options.fixtures);
	expect(
		() =>
			new AgentChannelHostService({
				...fixtureRun.options,
				fixtures,
				environment: 'production'
			})
	).toThrow('mock mode is unavailable in production');
	expect(fixtures).not.toHaveBeenCalled();
	expect(fixtureRun.live).not.toHaveBeenCalled();
});

test('reauthorizes a reviewed draft against the current room binding before any provider call', async () => {
	const fixtureRun = fixture();
	const host = new AgentChannelHostService(fixtureRun.options);
	const signal = new AbortController().signal;
	await host.subscribe(source, signal);
	await host.processNext(signal);
	const owner = { kind: 'owner', by: 'Daniel' } as const;
	const [draft] = fixtureRun.drafts.list(owner);
	fixtureRun.findBinding.mockResolvedValue({ ...binding, revision: 2 });
	await expect(
		fixtureRun.drafts.send({ id: draft.id, revision: draft.revision }, owner)
	).resolves.toMatchObject({ delivery: 'failed' });
	expect(fixtureRun.send).not.toHaveBeenCalled();
});
