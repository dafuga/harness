import { expect, test } from 'vitest';
import HubAgentCard, {
	agentInitials,
	openAgentChat,
	showsAreaTag
} from '../../src/components/projects-sessions/hub-home/HubAgentCard.svelte';
import HubAgentDetailPage, {
	countLabel,
	detailCounts,
	removeChannel,
	summaryLine
} from '../../src/components/projects-sessions/hub-home/HubAgentDetailPage.svelte';
import { dad, detail, markup, noop, trigger } from './hub-agents-personal.fixture';

test('the whole agent card is one button, and no Open chat button is rendered', () => {
	const body = markup(HubAgentCard, { agent: dad, scope: 'personal', onOpenChat: noop });
	expect(body).not.toMatch(/>\s*Open chat\s*</);
	expect(body).toMatch(/<button[^>]*aria-label="Open chat with Dad"/);
	expect(body).toMatch(/data-agent="dad"/);
});

test('clicking the card hands the agent id and its trigger to onOpenChat', () => {
	const calls: [string, HTMLElement][] = [];
	openAgentChat('dad', trigger, (id, el) => calls.push([id, el]));
	expect(calls).toEqual([['dad', trigger]]);
});

test('the Work/Personal tag shows only in the Both view', () => {
	expect(showsAreaTag('both')).toBe(true);
	expect(showsAreaTag('personal')).toBe(false);
	expect(showsAreaTag('work')).toBe(false);
	const both = markup(HubAgentCard, { agent: dad, scope: 'both', onOpenChat: noop });
	expect(both).toMatch(/class="pa-area" data-area="personal"/);
	expect(both).toContain('Personal</');
	const personal = markup(HubAgentCard, { agent: dad, scope: 'personal', onOpenChat: noop });
	expect(personal).not.toContain('pa-area');
});

test('the card shows the status chip, the activity with who it follows, and the initials', () => {
	const body = markup(HubAgentCard, { agent: dad, scope: 'personal', onOpenChat: noop });
	expect(body).toContain('Your move');
	expect(body).toContain('He played Bf5 · follows Dad');
	expect(agentInitials('Dad')).toBe('DA');
	expect(agentInitials('Uncle Henri')).toBe('UH');
});

test('the summary counts one person, three connected tools and two channels', () => {
	expect(countLabel(1, 'tool', 'tools')).toBe('1 tool');
	expect(countLabel(0, 'person', 'people')).toBe('0 people');
	expect(detailCounts(detail)).toEqual({ people: 1, tools: 3, channels: 2, tasks: 2 });
	expect(summaryLine(detail)).toBe('Follows 1 person · 3 tools · in 2 channels');
});

test('all five sections, the Connect action and the privacy footer render', () => {
	const body = markup(HubAgentDetailPage, {
		agent: detail,
		onBack: noop,
		onOpenChat: noop,
		onAddTool: noop,
		onAddChannel: noop,
		onRemoveChannel: async () => {}
	});
	for (const heading of ['What it does', 'Channels', 'Open tasks', 'Tools']) {
		expect(body).toContain(`>${heading}<`);
	}
	expect(body).toContain('>Follows<');
	expect(body).toContain(
		'Tools read on your own Mac. Anything the agent wants to send comes to you as a Send card first.'
	);
	expect(body.match(/>Connect</g)).toHaveLength(1);
	expect(body.match(/>Connected</g)).toHaveLength(3);
	expect(body).toContain('>Remove<');
	expect(body).toContain('Give a tool');
	expect(body).toContain('Add to channel');
});

test('removing a group hands its id to onRemoveChannel and reports a failure instead of throwing', async () => {
	const removed: string[] = [];
	expect(await removeChannel('family-chess', async (id) => void removed.push(id))).toBe(true);
	expect(removed).toEqual(['family-chess']);
	const failing = async () => {
		throw new Error('offline');
	};
	expect(await removeChannel('family-chess', failing)).toBe(false);
});

test('agent detail reuses DetailPanel with Back, Close, Open chat action, and privacy footer', () => {
	const renderDetail = (onClose?: () => void) =>
		markup(HubAgentDetailPage, {
			agent: detail,
			onBack: noop,
			onClose,
			onOpenChat: noop,
			onAddTool: noop,
			onAddChannel: noop,
			onRemoveChannel: async () => {}
		});
	for (const body of [renderDetail(), renderDetail(noop)]) {
		expect(body).toContain('data-harness-component="detail-panel"');
		expect(body).toContain('data-panel-kind="agent"');
		expect(body).toContain('aria-label="Back to agents"');
		expect(body).toContain('aria-label="Close"');
		expect(body).toContain('Follows 1 person · 3 tools · in 2 channels');
		expect(body).toContain('data-area="personal"');
		expect(body).toContain('hx-detail-panel-actions');
		expect(body).toContain('>Open chat<');
		expect(body).toContain('hx-detail-panel-foot');
	}
});
