import { readFileSync } from 'node:fs';
import { compile } from 'svelte/compiler';
import ts from 'typescript';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createLiveLists } from '../packages/hub/src/lib/preview/lists-live';
import { createHomeLive } from '../packages/hub/src/lib/preview/home-live';
import { createChatLive } from '../packages/hub/src/lib/preview/chat-live';
import { createLinkedReadsSession } from '../packages/hub/src/lib/preview/v13LinkedSession';
import { describeLinkedReadState } from '../packages/hub/src/lib/preview/v13LinkedReadsAdapter';
import { issueConfirmToken, submitFirstRealPageAnswer, readFirstRealPageLive } from '../packages/hub/src/lib/preview/v13FirstRealPageRuntime';

const network = vi.fn(() => { throw Error('MOCK forbids network'); });
beforeEach(() => {
	network.mockClear();
	vi.stubGlobal('fetch', network);
});
afterEach(() => {
	vi.unstubAllGlobals();
	expect(network).not.toHaveBeenCalled();
});

const source = readFileSync('output/ember/opus/build-v13-live2-preview.ts', 'utf8');
const pages = ['Agents', 'Plans', 'Reminders', 'Home', 'ChiefOfStaffWidget', 'NeedsYouList', 'NeedsYouAnswer'];
const stamp = '2030-01-01T00:00:00Z';
const ready = (value: object) => ({
	state: 'ready', linked: 1, answered: 1, value: { total: 1, unreadable: 0, readAt: stamp, ...value }
});

// Evaluate only the generator's template expressions. Never run its build, worktree or browser steps.
function evaluate(code: string, scope: Record<string, unknown>) {
	const js = ts.transpile(code, { target: ts.ScriptTarget.ES2022 });
	return Function(...Object.keys(scope), js)(...Object.values(scope));
}

function render(name: string, scope: Record<string, unknown> = {}) {
	const template = source.split('const ' + name + ' = `')[1].split(/`;\n\s*writeFileSync/)[0];
	return evaluate('return `' + template + '`;', {
		shellImport: './Shell.svelte', shellModules: { chiefWidgetImport: './Chief.svelte', feedbackWidgetImport: './Feedback.svelte', inlineNoticeImport: './Notice.svelte' },
		...scope
	});
}

function setup(green = pages, installed = true) {
	const client = {
		agents: vi.fn(async () => ready({ agents: [{ id: 'a', name: 'MOCK', state: 'working', task: 'Example' }] })),
		plans: vi.fn(async () => ready({ plans: [{ id: 'p', title: 'MOCK', steps: [] }] })),
		reminders: vi.fn(async () => ready({ reminders: [{ itemId: 'r', at: '2031-01-01T00:00:00Z' }] })),
		tasksBoard: vi.fn(async () => ready({ columns: [{ column: 'progress', total: 1 }, { column: 'blocked', total: 2 }] })),
		openAsks: vi.fn(async () => ready({ asks: [{ itemId: 'q' }] })),
		chiefMessages: vi.fn(async () => ready({ messages: [{ id: 'm', text: 'MOCK' }] })),
		send: vi.fn(async ({ id }: { id: string }) => ({ id, status: 'sent' })), close: vi.fn()
	};
	const session = { actor: { id: 'mock' } };
	const createLinkedReadsClient = vi.fn(() => client);
	const layout = render('layoutSvelte', { LIVE2_GREEN: green, LIVE2_INSTALLED: installed });
	const block = layout.slice(layout.indexOf('// Begin linked wrapper'), layout.indexOf('// End linked wrapper'));
	const wrapper = evaluate(block + '\nreturn { readPage, closeLinked, toggleChief, get chat() { return liveChat; } };', {
		createLiveLists, createHomeLive, createChatLive, createLinkedReadsSession, describeLinkedReadState,
		readFirstRealPageLive, createLinkedReadsClient, session, api: {}, forcedDataMode: 'live', forceSignIn: false,
		$state: (x: unknown) => x, shellNotice: null, showChiefWidget: false,
		fetch: network
	});
	return { client, session, wrapper, createLinkedReadsClient, layout };
}

test('MOCK gates before opening a link, including unknown pages', async () => {
	for (const scenario of [setup([], true), setup(pages, false)]) {
		for (const page of pages) expect((await scenario.wrapper.readPage(page)).value).toBeNull();
		await scenario.wrapper.toggleChief();
		expect(scenario.createLinkedReadsClient).not.toHaveBeenCalled();
	}
	const { wrapper, createLinkedReadsClient } = setup(['Tasks', 'Settings', 'ChiefOfStaffWidget']);
	for (const page of ['Tasks', 'Settings', 'Agents', 'ChiefOfStaffWidget', 'constructor'])
		expect((await wrapper.readPage(page)).value).toBeNull();
	expect(createLinkedReadsClient).not.toHaveBeenCalled();
});

test('MOCK shares one link and projects just the accepted page props', async () => {
	const { wrapper, client, createLinkedReadsClient } = setup();
	expect((await wrapper.readPage('Agents')).value).toMatchObject({ agents: [{ currentTask: 'Example' }] });
	expect((await wrapper.readPage('Plans')).value).toMatchObject({ plans: [{ title: 'MOCK' }] });
	expect((await wrapper.readPage('Reminders')).value).toMatchObject({ liveReminders: [{ id: 'r' }] });
	client.openAsks.mockResolvedValueOnce({ ...ready({ asks: [] }), linked: 3, answered: 3 });
	expect(await wrapper.readPage('Home')).toMatchObject({
		linked: 3, answered: 3, value: { overview: { activeAgentsCount: 1, blockedTasksCount: 2 } }
	});
	expect(client.openAsks).toHaveBeenCalledOnce();
	expect((await wrapper.readPage('NeedsYouAnswer', 'q')).value.ask.id).toBe('q');
	expect(createLinkedReadsClient).toHaveBeenCalledTimes(1);
	expect(client.send).not.toHaveBeenCalled();
});

test('MOCK drops late results after close, actor replacement and unlink', async () => {
	const { wrapper, client, session } = setup();
	await wrapper.toggleChief();
	const old = wrapper.chat;
	old.onDraftChange('Private MOCK');
	const pending = wrapper.readPage('Agents');
	wrapper.closeLinked();
	expect((await pending).value).toBeNull();
	expect(wrapper.chat).toBeNull();
	expect(await old.sendChiefMessage()).toBe(false);
	await wrapper.toggleChief();
	expect(wrapper.chat.draft).toBe('');
	const chat = wrapper.chat;
	session.actor.id = 'replacement';
	expect(await chat.sendChiefMessage()).toBe(false);
	await wrapper.readPage('Plans');
	expect(wrapper.chat).toBeNull();
	expect(client.close).toHaveBeenCalledTimes(2);
	await wrapper.toggleChief();
	client.plans.mockResolvedValueOnce({ state: 'none-linked' } as never);
	expect((await wrapper.readPage('Plans')).value).toBeNull();
	expect(wrapper.chat).toBeNull();
	expect((await wrapper.readPage('Plans')).value).toBeNull();
	expect(client.close).toHaveBeenCalledTimes(3);
	expect(client.send).not.toHaveBeenCalled();
});

test('MOCK accepts complete zero counts without inventing missing rows', async () => {
	const { wrapper, client } = setup();
	client.openAsks.mockResolvedValueOnce(ready({ asks: [], total: 0 }));
	expect(await wrapper.readPage('Home')).toMatchObject({
		status: 'ready', value: { overview: { needsYouCount: 0, activeAgentsCount: 1 } }
	});
	client.agents.mockResolvedValueOnce(ready({ agents: [], total: 0 }));
	expect(await wrapper.readPage('Agents')).toMatchObject({ status: 'ready', value: { agents: [] } });
	client.chiefMessages.mockResolvedValueOnce(ready({ messages: [] }));
	await wrapper.toggleChief();
	expect(wrapper.chat?.messages).toEqual([]);
	expect(client.send).not.toHaveBeenCalled();
});

test('MOCK rejects unavailable, partial and inconsistent results without filling gaps', async () => {
	const { wrapper, client } = setup();
	await wrapper.readPage('Agents');
	client.agents.mockRejectedValueOnce(Error('MOCK offline'));
	expect((await wrapper.readPage('Agents')).value).toBeNull();
	client.agents.mockResolvedValueOnce(ready({ agents: [], total: 1 }));
	expect((await wrapper.readPage('Agents')).value).toBeNull();
	client.plans.mockResolvedValueOnce(ready({ plans: [], unreadable: 1 }));
	expect((await wrapper.readPage('Plans')).value).toBeNull();
	await wrapper.toggleChief();
	client.tasksBoard.mockRejectedValueOnce(Error('MOCK unavailable'));
	expect((await wrapper.readPage('Home')).value).toBeNull();
	expect(wrapper.chat).toBeNull();
	expect(client.close).toHaveBeenCalledOnce();
});

test('MOCK only a current, explicit Chief send can write', async () => {
	const { client, wrapper } = setup();
	await wrapper.toggleChief();
	const old = wrapper.chat;
	old.onDraftChange('MOCK');
	old.close();
	expect(await old.sendChiefMessage()).toBe(false);
	await wrapper.toggleChief();
	expect(client.send).not.toHaveBeenCalled();
	expect(wrapper.chat.draft).toBe('');
	wrapper.chat.onDraftChange('MOCK');
	expect(await wrapper.chat.sendChiefMessage()).toBe(true);
	expect(client.send).toHaveBeenCalledWith(expect.objectContaining({ agentId: 'cos', itemId: 'cos', text: 'MOCK' }));
	expect(wrapper.chat.draft).toBe('');
	await wrapper.readPage('Home');
	expect(client.send).toHaveBeenCalledOnce();
	client.chiefMessages.mockResolvedValueOnce({ state: 'none-linked' } as never);
	wrapper.chat.close();
	await wrapper.toggleChief();
	expect(wrapper.chat).toBeNull();
	expect(client.close).toHaveBeenCalledOnce();
});

test('MOCK compiles generated Svelte without running the build or browser', () => {
	const layout = setup().layout;
	expect(layout).toContain('{#snippet topbarActions()}');
	const shell = layout.split('<HubPagesShell')[1].split('</HubPagesShell>')[0];
	expect(shell).toContain('<FeedbackWidget');
	expect(layout).not.toContain('right: 68px');
	expect(layout).not.toContain('right: 172px');
	expect(source).toContain('const LIVE2_INSTALLED = true;');
	expect(source).toContain('11d4d0b7ec8');
	expect(source).toContain('live2-source.json');
	expect(source).toContain('--build-only');
	expect(layout).toContain('chiefOfStaff={toggleChief}');
	expect(layout).toContain('onDestroy(closeLinked)');
	expect(layout).toContain('{#key session.actor.id');
	expect(layout).not.toMatch(/fetch\(|homeSnapshot/);
	compile(layout, { filename: 'Layout.svelte' });
	for (const page of [...pages, 'Tasks']) {
		const output = render('pageSvelte', {
			p: { spec: { page, label: page }, entryImport: './Page.svelte', bindings: { populatedProps: {} }, dataMode: 'live' },
			extraSampleCatalog: 'const SAMPLE_ITEMS_BY_ID = {};', disabledReasons: {}, disabledButtonLabels: {},
			isProjectRoute: false, isTaskRoute: false, isTasksListRoute: false, hasPartIdParam: false,
			hasItemIdParam: page === 'NeedsYouAnswer', signOutOps: [],
			actionPlan: { routes: [], filters: [], localToggles: [], operations: [] }
		});
		expect(output).not.toMatch(/fetch\(|homeSnapshot/);
		expect(output).toContain('return hubSync.readPage(PAGE_NAME, page.params.itemId)');
		expect(output).toContain('if (!event.isTrusted || event.eventPhase === 0) return;');
		expect(output).toContain("if (PAGE_NAME === 'NeedsYouAnswer' &&");
		compile(output, { filename: page + '.svelte' });
	}
});

test('MOCK hides partial chat and ignores late chat and list replies', async () => {
	const { client, wrapper } = setup();
	client.chiefMessages.mockResolvedValueOnce({ ...ready({ messages: [{ text: 'MOCK' }] }), linked: 2 });
	await wrapper.toggleChief();
	expect(wrapper.chat).toBeNull();
	const opening = wrapper.toggleChief();
	const list = wrapper.readPage('Agents');
	await Promise.resolve();
	expect(client.agents).toHaveBeenCalledOnce();
	wrapper.closeLinked();
	await opening;
	expect(wrapper.chat).toBeNull();
	expect((await list).value).toBeNull();
	expect(client.send).not.toHaveBeenCalled();
});

test('MOCK rejects cached Needs you results after unlink', async () => {
	const { client, wrapper } = setup();
	expect((await wrapper.readPage('NeedsYouList')).value.asks).toHaveLength(1);
	client.openAsks.mockResolvedValueOnce({ state: 'none-linked' } as never);
	expect((await wrapper.readPage('NeedsYouList')).value).toBeNull();
	expect(client.close).toHaveBeenCalledOnce();
});

test('MOCK first visit without a Mac gives the link prompt and closes the client', async () => {
	const { client, wrapper } = setup();
	client.openAsks.mockResolvedValueOnce({ state: 'none-linked' } as never);
	const outcome = await wrapper.readPage('NeedsYouList');
	expect(outcome.error?.message).toContain('Link your Mac');
	expect(client.close).toHaveBeenCalledOnce();
});

test('MOCK integrated pages preserve unavailable values and honest delivery', async () => {
	const read = (path: string) => readFileSync('packages/reports/src/built/' + path + '.svelte', 'utf8');
	const home = read('pages/HubHomePage');
	const chief = read('components/ChiefOfStaffWidget');
	const reminders = read('pages/HubRemindersPage');
	for (const view of [home, chief, reminders]) compile(view, { filename: 'Page.svelte' });
	expect(home).toContain('{#if quota && computers}');
	expect(reminders).toContain("Personal reminders aren't shown here yet.");
	expect(chief).not.toContain('oninput={onDraftChange}');
	expect(chief).toContain('onDraftChange(event.currentTarget.value)');
	expect(chief).not.toContain('No computer linked');
	const script = chief.split('<script lang="ts">')[1].split('</script>')[0];
	const handler = script.slice(script.indexOf('async function handleSend'));
	for (const status of [false, true]) {
		const send = vi.fn(async () => status);
		const chat = evaluate('let sending = false, errorMsg = null, draftText = "MOCK";' +
			handler + '\nreturn { handleSend, get draft() { return draftText; }};', { sendChiefMessage: send, onDraftChange: vi.fn() });
		await chat.handleSend();
		expect(send).toHaveBeenCalledOnce();
		expect(chat.draft).toBe(status ? '' : 'MOCK');
	}
});

test('MOCK Tasks uses its scoped adapter with a trusted confirm button', () => {
	const tasks = readFileSync('output/HubTasksPage/HubTasksPage.svelte', 'utf8');
	expect(tasks).toContain('event.isTrusted');
	expect(source).toContain('createTasksLive(');
	expect(source).toContain('<LiveTasks');
});


test('MOCK inline confirm matches a visible current selection and consumes it once', async () => {
	const ask = { itemId: 'q1', question: 'Publish fixture?', since: stamp, confirm: 'deploy', options: [{ label: 'Publish' }] };
	const sendAnswer = vi.fn(async () => ({ ok: true, status: 'sent', message: 'Sent' }));
	const liveProps = { asks: [ask] };
	let visible = true;
	class Control {
		constructor(readonly dataset: { action: string }) {}
		closest(name: string) { return name === 'button' ? this : card; }
		getClientRects() { return [{}]; }
		checkVisibility() { return visible; }
	}
	const option = new Control({ action: 'selectOption' });
	const button = new Control({ action: 'submitAnswer' });
	const card = { querySelectorAll: () => [option], querySelector: () => ({ innerText: 'Send “Publish”?' }) };
	const block = source.slice(source.indexOf('// Inline answers share'), source.indexOf('onMount(() => {', source.indexOf('// Inline answers share')));
	const api = evaluate(block + '\nreturn { rememberChoice, submitInline };', {
		issueConfirmToken, submitFirstRealPageAnswer, Element: Control, liveProps,
		hostEl: { querySelectorAll: () => [card], contains: (value: unknown) => value === card },
		hubSync: { getLinkedSession: () => ({ sendAnswer }) }, effectiveMode: 'live',
		staleNotice: null, loadError: null, setTimeout: vi.fn()
	});
	const click = { isTrusted: true, eventPhase: 2, target: button };
	const submit = (event = click) => api.submitInline(ask, 0, event);
	await expect(submit()).rejects.toThrow();
	api.rememberChoice(click, option);
	await expect(submit({ ...click, isTrusted: false })).rejects.toThrow();
	await expect(submit({ ...click, eventPhase: 0 })).rejects.toThrow();
	visible = false;
	await expect(submit()).rejects.toThrow();
	visible = true;
	liveProps.asks = [{ ...ask, since: 'later' }];
	await expect(submit()).rejects.toThrow();
	expect(sendAnswer).not.toHaveBeenCalled();
	liveProps.asks = [ask];
	api.rememberChoice(click, option);
	await submit();
	await expect(submit()).rejects.toThrow();
	expect(sendAnswer).toHaveBeenCalledOnce();
	expect(sendAnswer).toHaveBeenCalledWith(ask, expect.objectContaining({ optionIndex: 0, confirmed: true }));
});

test('MOCK displays the owner and age without changing the signed question version', async () => {
	const { client, wrapper } = setup();
	const since = new Date(Date.now() - 25 * 60000).toISOString();
	client.openAsks.mockResolvedValueOnce(ready({ asks: [{ itemId: 'a', since, agentName: 'Example team' }] }));
	expect((await wrapper.readPage('NeedsYouList')).value.asks[0]).toMatchObject({
		since, agentId: 'Example team', createdAt: '25 min ago'
	});
});

test('MOCK an agent id cannot substitute for an owner name', async () => {
	const { client, wrapper } = setup();
	const since = new Date(Date.now() - 121 * 60000).toISOString();
	client.openAsks.mockResolvedValueOnce(ready({ asks: [{ itemId: 'a', since, agentId: 'agent-bot-id' }] }));
	expect((await wrapper.readPage('NeedsYouList')).value.asks[0]).toMatchObject({
		since, agentId: 'Team', createdAt: '2 h ago'
	});
});
