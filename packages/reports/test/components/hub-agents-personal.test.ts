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
import HubPersonalAgentsView from '../../src/components/projects-sessions/hub-home/HubPersonalAgentsView.svelte';
import HubPersonalChatOverlay from '../../src/components/projects-sessions/hub-home/HubPersonalChatOverlay.svelte';
import { dad, detail, markup, noop, trigger } from './hub-agents-personal.fixture';
import { actions, liveActions } from './hub-personal-workspace.fixture';

const detailPage = { agent: detail, onBack: noop, onOpenChat: noop };
const agentsView = {
	agents: [dad],
	scope: 'both' as const,
	onOpenChat: noop,
	onSelectDetail: noop,
	onClearDetail: noop
};
const overlay = {
	agent: dad,
	drafts: [],
	onOpenDetail: noop,
	onClose: noop,
	draftActions: { send: async () => {}, discard: async () => {}, edit: async () => {} }
};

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

test('a detail page with nowhere to save tools or channels offers none of those controls', () => {
	const body = markup(HubAgentDetailPage, detailPage);
	for (const control of ['Give a tool', 'Add to channel', '>Remove<']) {
		expect(body).not.toContain(control);
	}
	expect(body).toContain('Family chess');
	expect(body).toContain('>Tools<');
});

test('the Agents page offers adding only where the surface can save it', () => {
	const live = { ...agentsView, actions: liveActions };
	expect(markup(HubPersonalAgentsView, live)).not.toContain('Add agent');
	const liveDetail = markup(HubPersonalAgentsView, { ...live, selectedDetail: detail });
	for (const control of ['Give a tool', 'Add to channel', '>Remove<']) {
		expect(liveDetail).not.toContain(control);
	}
	const saving = { ...agentsView, actions };
	expect(markup(HubPersonalAgentsView, saving)).toContain('Add agent');
	const savingDetail = markup(HubPersonalAgentsView, { ...saving, selectedDetail: detail });
	for (const control of ['Give a tool', 'Add to channel', '>Remove<']) {
		expect(savingDetail).toContain(control);
	}
});

test('a chat that cannot deliver a message has no message box', () => {
	const silent = markup(HubPersonalChatOverlay, overlay);
	expect(silent).not.toContain('Message Dad');
	expect(silent).not.toContain('Write below');
	expect(silent).toContain('No messages yet.');
	const talking = markup(HubPersonalChatOverlay, { ...overlay, onSendMessage: async () => {} });
	expect(talking).toContain('aria-label="Message Dad"');
	expect(talking).toContain('Write below to talk with Dad.');
});
