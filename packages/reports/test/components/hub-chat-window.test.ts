import { render } from 'svelte/server';
import { expect, test, vi } from 'vitest';
import type { ComponentProps } from 'svelte';
import ChatWindow from '../../src/components/projects-sessions/hub-home/ChatWindow.svelte';
import HubPersonalChatOverlay from '../../src/components/projects-sessions/hub-home/HubPersonalChatOverlay.svelte';
import EmptyMessage from '../../src/components/projects-sessions/hub-home/EmptyMessage.svelte';
import { personal, view, sharedProps } from './hub-personal-workspace.fixture';
import type { PersonalAgentSummary } from '../../src/components/projects-sessions/hub-home/personalAgents.types';

const agent = {
	id: 'a',
	name: 'Jo',
	area: 'personal',
	status: { tone: 'working', label: 'Working' },
	activity: 'Reading',
	followsLabel: 'Personal'
} as const;
const props: ComponentProps<typeof HubPersonalChatOverlay> = {
	agent,
	agents: [agent, { ...agent, id: 'b', name: 'Sam' }],
	drafts: [],
	onOpenDetail: vi.fn(),
	onSwitch: vi.fn(),
	onClose: vi.fn(),
	onSendMessage: vi.fn(),
	draftActions: { send: vi.fn(), discard: vi.fn(), edit: vi.fn() }
};

test('without a transport the chat cannot submit or dictate', () => {
	const html = render(HubPersonalChatOverlay, { props: { ...props, canSend: false } }).body;
	expect(html).toContain('Personal chat is unavailable');
	expect(html).not.toContain('Dictate to');
	expect(html).not.toContain('<textarea');
	expect(html).toContain('Switch agent');
});

test('long conversations fold earlier messages and linkify recent text safely', () => {
	const messages = Array.from({ length: 10 }, (_, i) => ({
		id: String(i),
		agentId: 'a',
		from: 'agent' as const,
		text: i === 9 ? 'See https://example.org/docs' : 'line-' + i,
		at: '2026-12-20T05:46:00Z'
	}));
	const html = render(HubPersonalChatOverlay, { props: { ...props, messages } }).body;
	expect(html).toContain('Show 2 earlier messages');
	expect(html).not.toContain('line-1');
	expect(html).toContain('line-2');
	expect(html).toContain('href="https://example.org/docs"');
	expect(html).toContain('noopener noreferrer');
});

test('errors announce retry without inventing an action for empty results', () => {
	const html = render(EmptyMessage, {
		props: { kind: 'error', text: 'Cannot load', retry: vi.fn() }
	}).body;
	expect(html).toContain('role="alert"');
	expect(html).toContain('Try again');
	expect(render(EmptyMessage, { props: { text: 'Nothing here' } }).body).not.toContain('Try again');
});

const summary = (id: string, name: string, area: 'work' | 'personal'): PersonalAgentSummary => ({
	id,
	name,
	area,
	status: { tone: 'working', label: 'Working' },
	activity: 'Active',
	followsLabel: area === 'work' ? 'Work' : 'Personal'
});

test('ChatWindow orders messages chronologically and isolates agent drafts, chess, and scope', () => {
	const dad = summary('dad', 'Dad', 'personal');
	const other = summary('family', 'Family', 'personal');
	const atlas = summary('atlas', 'Atlas', 'work');
	const messages = [
		{
			id: 'm2',
			agentId: 'dad',
			from: 'agent' as const,
			text: 'Second note',
			at: '2026-12-20T09:05:00Z'
		},
		{
			id: 'm-other',
			agentId: 'family',
			from: 'agent' as const,
			text: 'Private family note',
			at: '2026-12-20T09:02:00Z'
		},
		{
			id: 'm1',
			agentId: 'dad',
			from: 'you' as const,
			text: 'First note',
			at: '2026-12-20T09:01:00Z'
		}
	];
	const html = render(ChatWindow, {
		props: {
			agent: dad,
			agents: [dad, other, atlas],
			scope: 'personal',
			view,
			actions: sharedProps.actions,
			personal: {
				...personal,
				mock: true,
				chess: personal.chess ? { ...personal.chess, agentId: 'family' } : null,
				messages
			},
			send: sharedProps.send,
			receipt: sharedProps.receipt,
			onOpenDetail: vi.fn(),
			onSwitch: vi.fn(),
			onClose: vi.fn()
		}
	}).body;
	expect(html.indexOf('First note')).toBeGreaterThan(-1);
	expect(html.indexOf('First note')).toBeLessThan(html.indexOf('Second note'));
	expect(html).not.toContain('Private family note');
	expect(html).not.toContain('chess-square');
	expect(html).toContain('Dad');
	expect(html).toContain('Family');
	expect(html).not.toContain('<option value="atlas">');
});

test('ChatWindow keeps live work agents on the scoped dock thread and disables personal send without mock transport', () => {
	const atlas = summary('atlas', 'Atlas', 'work');
	const dad = summary('dad', 'Dad', 'personal');
	const callbacks = { onOpenDetail: vi.fn(), onSwitch: vi.fn(), onClose: vi.fn() };
	const common = {
		view,
		actions: sharedProps.actions,
		send: sharedProps.send,
		receipt: sharedProps.receipt,
		...callbacks
	};
	const liveHtml = render(ChatWindow, {
		props: { ...common, agent: atlas, agents: [atlas, dad], scope: 'work', personal }
	}).body;
	expect(liveHtml).toContain('data-part="ChatWindow"');
	expect(liveHtml).not.toContain('display: contents');
	expect(liveHtml).toContain('hd-chat');
	expect(liveHtml).toContain('Message Atlas');

	const readonlyHtml = render(ChatWindow, {
		props: {
			...common,
			agent: dad,
			agents: [dad],
			scope: 'personal',
			personal: { ...personal, mock: false }
		}
	}).body;
	expect(readonlyHtml).toContain('Personal chat is unavailable');
	expect(readonlyHtml).not.toContain('<textarea');
});
