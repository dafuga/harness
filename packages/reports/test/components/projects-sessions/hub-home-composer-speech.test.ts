import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import HubHomeComposer from '../../../src/components/projects-sessions/hub-home/HubHomeComposer.svelte';
import HubPersonalChatOverlay from '../../../src/components/projects-sessions/hub-home/HubPersonalChatOverlay.svelte';
import OtherAnswerModal from '../../../src/components/explorer-ui/explorer-kit/OtherAnswerModal.svelte';
import type { HomeAgent } from '../../../src/lib/projects-sessions/hub-home/hubHome.types';

const chiefAgent: HomeAgent = {
	id: 'cos',
	name: 'Chief of Staff',
	state: 'working',
	sessions: 1,
	tasks: [],
	subAgents: { sessions: 0, tasks: [] },
	itemId: null,
	task: 'Reviewing queue',
	machine: 'daniel-primary-mbp',
	model: 'gemini-4-neon',
	since: '2026-12-15T15:00:00.000Z',
	question: null,
	messages: []
};

test('Chief chat composer renders the shared mic button beside the message field', () => {
	const { body } = render(HubHomeComposer, {
		props: {
			agents: [chiefAgent],
			agentId: 'cos',
			send: async () => ({ id: 'm1', status: 'sent' as const })
		}
	});
	expect(body).toContain('aria-label="Dictate to Chief of Staff"');
	expect(body).toContain('hx-mic-btn');
	expect(body).toContain('aria-label="Send"');
});

test('Personal chat overlay renders the shared mic button beside the composer input', () => {
	const { body } = render(HubPersonalChatOverlay, {
		props: {
			agent: {
				id: 'cos',
				name: 'Chief of Staff',
				area: 'work',
				status: { label: 'Working', tone: 'working' },
				activity: 'Tracking tasks',
				followsLabel: 'Work'
			},
			drafts: [],
			onSendMessage: async () => {},
			onOpenDetail: () => {},
			onClose: () => {},
			draftActions: {
				send: async () => {},
				discard: async () => {},
				edit: async () => {}
			}
		}
	});
	expect(body).toContain('aria-label="Dictate to Chief of Staff"');
	expect(body).toContain('hx-mic-btn');
});

test('OtherAnswerModal renders the shared mic button for dictated answers', () => {
	const { body } = render(OtherAnswerModal, {
		props: {
			question: 'Which engine should we pick?',
			maxlength: 2000,
			onsend: () => {},
			onclose: () => {}
		}
	});
	expect(body).toContain('aria-label="Dictate answer"');
	expect(body).toContain('hx-mic-btn');
});
