import { render } from 'svelte/server';
import { expect, test, vi } from 'vitest';
import type { ComponentProps } from 'svelte';
import HubPersonalChatOverlay from '../../src/components/projects-sessions/hub-home/HubPersonalChatOverlay.svelte';
import EmptyMessage from '../../src/components/projects-sessions/hub-home/EmptyMessage.svelte';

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
