import { expect, test } from 'vitest';
import HubAddChannelDialog, {
	BEHAVIOR_OPTIONS,
	POSTS_AS_AGENT,
	channelsFor,
	submitAddChannel
} from '../../src/components/projects-sessions/hub-home/HubAddChannelDialog.svelte';
import HubAddToolDialog, {
	DEFAULT_READ_SCOPE,
	SEND_RULE,
	addToolInput,
	availableToolKinds,
	scopeLabel
} from '../../src/components/projects-sessions/hub-home/HubAddToolDialog.svelte';
import HubNewAgentDialog, {
	addFollow,
	canCreateAgent,
	submitNewAgent,
	toggleTool
} from '../../src/components/projects-sessions/hub-home/HubNewAgentDialog.svelte';
import { channels, markup, noop } from './hub-agents-personal.fixture';

const blank = { name: '', area: 'personal' as const, instructions: '', follows: [], tools: [] };

test('a name is required, and a dialog with no name submits nothing', async () => {
	expect(canCreateAgent({ ...blank, name: '  ' })).toBe(false);
	const calls: unknown[] = [];
	expect(await submitNewAgent(blank, async (input) => void calls.push(input))).toBe(false);
	expect(calls).toEqual([]);
});

test('an agent with zero people (like Chores) is created', async () => {
	const calls: unknown[] = [];
	const chores = { ...blank, name: 'Chores' };
	expect(await submitNewAgent(chores, async (input) => void calls.push(input))).toBe(true);
	expect(calls).toEqual([
		{ name: 'Chores', area: 'personal', instructions: '', follows: [], tools: [] }
	]);
});

test('the payload carries the name, area, instructions, followed people and tools exactly', async () => {
	const calls: unknown[] = [];
	const draft = {
		name: ' Dad ',
		area: 'personal' as const,
		instructions: ' Keep track of my messages. ',
		follows: addFollow(addFollow([], 'Dad'), 'dad '),
		tools: toggleTool(toggleTool([], 'email'), 'imessage')
	};
	await submitNewAgent(draft, async (input) => void calls.push(input));
	expect(calls).toEqual([
		{
			name: 'Dad',
			area: 'personal',
			instructions: 'Keep track of my messages.',
			follows: ['Dad'],
			tools: ['imessage', 'email']
		}
	]);
});

test('people are added once, blank names are skipped, and a tool toggles off again', () => {
	expect(addFollow([], '  ')).toEqual([]);
	expect(toggleTool(['imessage', 'email'], 'imessage')).toEqual(['email']);
});

test('the open New agent dialog shows the send-card notice and a disabled Create agent', () => {
	const body = markup(HubNewAgentDialog, { open: true, onSubmit: async () => {}, onClose: noop });
	expect(body).toContain(
		'It can read. Anything it wants to send comes to you as a Send card first.'
	);
	expect(body).toMatch(/<button[^>]*disabled[^>]*>Create agent</);
	expect(body).toMatch(/aria-checked="true"[^>]*>Personal</);
});

test('the tool picker offers only the tools the agent does not have yet', () => {
	expect(availableToolKinds(['imessage', 'email', 'calendar'])).toEqual([
		'whatsapp',
		'telegram',
		'slack',
		'photos'
	]);
});

test('the read scope defaults to the followed people, and the send rule is locked', () => {
	expect(DEFAULT_READ_SCOPE).toBe('followed');
	expect(scopeLabel('followed', 'Dad')).toBe('Only chats with Dad');
	const body = markup(HubAddToolDialog, {
		open: true,
		agentName: 'Dad',
		followedSummary: 'Dad',
		existingTools: ['imessage'],
		onSubmit: async () => {},
		onClose: noop
	});
	expect(body).toContain('Only chats with Dad');
	expect(body).toContain('Always asks you first');
	expect(body).toContain(SEND_RULE);
	expect(body).not.toContain('role="switch"');
});

test('Give tool emits the chosen tool and read scope', () => {
	expect(addToolInput('whatsapp', 'followed')).toEqual({
		tool: 'whatsapp',
		readScope: 'followed'
	});
});

test('the groups are filtered by platform and search, and a joined group is marked', () => {
	expect(channelsFor(channels, 'telegram', '').map((c) => c.name)).toEqual([
		'Family chess',
		'Cousins',
		'Sailing club'
	]);
	expect(channelsFor(channels, 'telegram', 'SAIL').map((c) => c.name)).toEqual(['Sailing club']);
	const body = markup(HubAddChannelDialog, {
		open: true,
		agentName: 'Dad',
		availableChannels: channels,
		onSubmit: async () => {},
		onClose: noop
	});
	expect(body).toContain('Already in this group');
	expect(body).toMatch(/<button[^>]*disabled[^>]*>\s*<span[^>]*>Family chess/);
});

test('a joined group cannot be chosen, and the chosen group is added with mention-only', async () => {
	const calls: unknown[] = [];
	const onSubmit = async (input: unknown) => void calls.push(input);
	const base = { platform: 'telegram' as const, behavior: 'mention-only' as const };
	expect(await submitAddChannel({ ...base, channelId: 'family-chess' }, channels, onSubmit)).toBe(
		false
	);
	expect(await submitAddChannel({ ...base, channelId: null }, channels, onSubmit)).toBe(false);
	expect(await submitAddChannel({ ...base, channelId: 'cousins' }, channels, onSubmit)).toBe(true);
	expect(calls).toEqual([{ channelId: 'cousins', platform: 'telegram', behavior: 'mention-only' }]);
});

test('answering when mentioned is recommended, and the posts-as-agent notice is shown', () => {
	expect(BEHAVIOR_OPTIONS[0]).toMatchObject({
		value: 'mention-only',
		label: 'Answers when mentioned',
		note: 'Recommended'
	});
	const body = markup(HubAddChannelDialog, {
		open: true,
		agentName: 'Dad',
		availableChannels: channels,
		onSubmit: async () => {},
		onClose: noop
	});
	expect(body).toContain(POSTS_AS_AGENT);
	expect(body).toContain('It posts as the agent, never as you.');
});
