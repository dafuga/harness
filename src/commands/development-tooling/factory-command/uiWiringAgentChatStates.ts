// @harness-uid u_ac9k2m7x4p
import type { BindingLike, NormalizablePlan, StateLike } from './uiWiringReplayNormalize.types';
import type { ComponentSlotMap } from './uiWiringSlotMap.types';

const AC_COMP = 'packages/reports/src/built/components/AgentChat.svelte';

export function isAgentChatTarget(target: string): boolean {
	return /^AgentChat$/i.test(target.trim());
}

const SAMPLE_CHATS = [
	{ id: 'agent-atlas', initials: 'AT', name: 'Atlas', status: 'needs_you', preview: 'Asked: approve the release candidate?', time: '2026-12-14T14:26:00.000Z', unreadCount: 1, task: 'Release gate', machine: 'Studio Mac' },
	{ id: 'agent-coordinator-1', initials: 'CS', name: 'Chief of Staff', status: 'working', preview: 'Two sessions finished; nothing needs you.', time: '2026-12-14T14:24:00.000Z', unreadCount: 2, task: 'Watching 9 sessions', machine: 'Studio Mac' },
	{ id: 'agent-birch', initials: 'BI', name: 'Birch', status: 'working', preview: 'You: Looks good. Can you check it on a small phone?', time: '2026-12-14T14:20:00.000Z', unreadCount: 0, task: 'Onboarding copy', machine: 'Laptop' },
	{ id: 'agent-delta', initials: 'DE', name: 'Delta', status: 'idle', preview: 'Last active 2 h ago', time: '2026-12-14T12:05:00.000Z', unreadCount: 0, task: 'Idle', machine: 'Laptop' }
];

const SAMPLE_AGENT = { id: 'agent-birch', initials: 'BI', name: 'Birch', status: 'working', task: 'Onboarding copy', machine: 'Laptop', workingLabel: 'Birch is working · 2 min' };

const makeMessages = (lastDelivery: string = 'delivered') => [
	{ id: 'm-1', author: 'you', text: 'Keep the welcome screen to two short sentences.', time: '2026-12-14T14:05:00.000Z', deliveryState: 'delivered' },
	{ id: 'm-2', author: 'agent', text: 'Done. Preview: https://example.com/preview/onboarding', time: '2026-12-14T14:11:00.000Z', workSummary: { label: 'Worked 6 min · 18 steps', counts: ['Read 9 files', 'Edited 3 files', 'Ran 4 commands'] } },
	{ id: 'm-3', author: 'you', text: 'Looks good. Can you check it on a small phone?', time: '2026-12-14T14:20:00.000Z', deliveryState: lastDelivery }
];

function acProps(over: Record<string, unknown> = {}) {
	return {
		[AC_COMP]: {
			view: 'thread',
			chats: SAMPLE_CHATS,
			activeAgent: SAMPLE_AGENT,
			conversation: 'ready',
			messages: makeMessages('delivered'),
			draft: '',
			sendError: null,
			unconfirmedNotice: null,
			loadingEarlier: false,
			sessionDivider: null,
			locked: false,
			loading: false,
			loadError: null,
			...over
		}
	};
}

export function agentChatDefaultBindings(comp = AC_COMP): BindingLike[] {
	const local = (kind: 'field' | 'action', selector: string, label: string, prop: string, step: string): BindingLike => ({
		kind, selector, label, component: comp, prop, factory: 'ui-local', step, port: prop, apiRequest: 'local only',
		module: `output/built-factories/ui-local/steps/${step}/${step}.ts`, moduleSha256: null, definitionSha256: null
	});
	return [
		local('field', 'section.ac-shell', 'Active view (chats, thread, whatIsShown, privacy)', 'view', 'chat-view'),
		local('field', 'div.ac-list', 'Chats list sorted newest first', 'chats', 'chat-list'),
		local('field', 'header.ac-head', 'Active agent header summary', 'activeAgent', 'active-agent'),
		local('field', 'div.ac-messages[data-conversation]', 'Conversation state from ReadAgentMessages (ready or none)', 'conversation', 'read-agent-messages'),
		local('field', 'div.ac-messages', 'Conversation messages from ReadAgentMessages (agentId, after)', 'messages', 'read-agent-messages'),
		local('field', 'textarea.ac-input', 'Composer draft text (never locked)', 'draft', 'chat-draft'),
		local('field', 'div.ac-banner--err', 'Send failure notice', 'sendError', 'send-error'),
		local('field', 'div.ac-banner--warn', 'Unconfirmed delivery notice', 'unconfirmedNotice', 'unconfirmed-notice'),
		local('field', 'div.ac-earlier-status', 'Loading earlier messages indicator', 'loadingEarlier', 'loading-earlier'),
		local('field', 'div.ac-session-sep', 'New session divider label', 'sessionDivider', 'session-divider'),
		local('field', 'div.ac-privacy-lock', 'Browser approval lock flag', 'locked', 'privacy-locked'),
		local('field', 'div.ac-status[data-status="loading"]', 'Loading flag', 'loading', 'chat-status'),
		local('field', 'div.ac-status[data-status="error"]', 'Load error', 'loadError', 'chat-status'),
		local('action', 'button.ac-chat-row', 'Open agent chat (whole row)', 'selectAgent', 'select-agent'),
		local('action', 'button.ac-send', 'SendAgentMessage (agentId, text, messageId -> waiting/delivered/not-delivered)', 'sendMessage', 'send-agent-message'),
		local('action', 'textarea.ac-input', 'Update composer draft text', 'onDraftChange', 'draft-change'),
		local('action', 'button.ac-retry-send', 'Retry failed/unconfirmed message with same id', 'retrySend', 'retry-send'),
		local('action', 'button.ac-load-earlier', 'Load 30 earlier messages', 'loadEarlier', 'load-earlier'),
		local('action', 'button.ac-back', 'Back to chats list', 'openChatsList', 'open-chats-list'),
		local('action', 'button.ac-what-shown', 'Open What is shown panel', 'openWhatIsShown', 'open-what-shown'),
		local('action', 'button.ac-privacy-btn', 'Open Privacy & recovery panel', 'openPrivacy', 'open-privacy'),
		local('action', 'button.ac-request-approval', 'Request browser approval', 'requestApproval', 'request-approval'),
		local('action', 'button.ac-close', 'Close chat and return focus', 'close', 'close-chat')
	];
}

export function agentChatSlotMap(comp = AC_COMP): ComponentSlotMap {
	return {
		component: comp,
		containerSelector: 'section.ac-shell',
		slots: [
			{ selector: 'header.ac-head', kind: 'meta', label: 'Agent name, task, machine, status pill, back and close', source: 'activeAgent' },
			{ selector: 'div.ac-messages', kind: 'body', label: 'Scrollable message thread rendered via shared ChatMessage', source: 'messages' },
			{ selector: 'div.ac-list', kind: 'body', label: 'Newest-first agent chats list (whole row clickable)', source: 'chats', optional: true },
			{ selector: 'div.ac-banner--err', kind: 'meta', label: 'Send failure notice with Try again', source: 'sendError', optional: true }
		]
	};
}

export function agentChatStates(): StateLike[] {
	const pop = acProps();
	return [
		{ name: 'populated', when: 'Active agent thread with shared ChatMessage bubbles and folded work line', shows: 'Shows Birch header, date separator, gold own bubbles, raised agent bubble with clickable link, folded work line, Lisbon time, and composer', fixtureProps: pop },
		{ name: 'chatsList', when: 'Chats list view showing every agent newest first', shows: 'Whole agent row opens chat (no Open chat button); shows unread count, status pill, last preview, and Lisbon time', fixtureProps: acProps({ view: 'chats' }) },
		{ name: 'sending', when: 'Own message is being sent', shows: 'Shows Sending… on own bubble and disables Send button to prevent double send', fixtureProps: acProps({ messages: makeMessages('sending') }) },
		{ name: 'queued', when: 'Agent is finishing a step so message is queued', shows: 'Shows Queued · Birch is finishing a step under own bubble', fixtureProps: acProps({ messages: makeMessages('queued') }) },
		{ name: 'sendFailed', when: 'Send failed due to no connection', shows: 'Shows red banner "Not sent: no connection. Your message is kept." with Try again; keeps draft in composer', fixtureProps: acProps({ messages: makeMessages('failed'), draft: 'Looks good. Can you check it on a small phone?', sendError: 'Not sent: no connection. Your message is kept.' }) },
		{ name: 'unconfirmed', when: 'Delivery outcome is uncertain', shows: 'Shows amber banner "Delivery unconfirmed. Your message is kept." with Try again reusing same id; never auto-resends', fixtureProps: acProps({ messages: makeMessages('unconfirmed'), draft: 'Looks good. Can you check it on a small phone?', unconfirmedNotice: 'Delivery unconfirmed. Your message is kept.' }) },
		{ name: 'loadingEarlier', when: 'Scrolling up loads 30 earlier messages with a new session boundary', shows: 'Shows "Loading earlier messages…" and "Birch started a new session" divider above the messages', fixtureProps: acProps({ loadingEarlier: true, sessionDivider: 'Birch started a new session' }) },
		{ name: 'whatIsShown', when: 'User opens What is shown info panel', shows: 'Explains Shown as messages, Folded into one line (counts only, never commands/output), and Never in chat', fixtureProps: acProps({ view: 'whatIsShown' }) },
		{ name: 'privacyLocked', when: 'Browser is not yet approved for encrypted chats', shows: 'Shows Approve this browser with Request approval and Recovery options; hides messages until approved', fixtureProps: acProps({ view: 'privacy', locked: true }) },
		{ name: 'escapeCloses', when: 'User presses Escape in chat', shows: 'Closes chat and returns focus to opener', fixtureProps: pop, reach: { clicks: [{ selector: 'button.ac-close', press: 'Escape' }], action: { prop: 'close', outcome: 'resolves', expectedCalls: 1 }, expectedActionCalls: 1 } },
		{ name: 'noConversation', when: 'ReadAgentMessages returns conversation: "none" (agent has no chat item yet)', shows: 'Shows "No conversation yet" — never shows an empty list as if everything had been read', fixtureProps: acProps({ conversation: 'none', messages: [] }) },
		{ name: 'empty', when: 'Thread has conversation: "ready" and zero messages yet', shows: 'Calm empty line "No messages yet. Send a message below." with composer ready', fixtureProps: acProps({ conversation: 'ready', messages: [] }) },
		{ name: 'loading', when: 'loading prop is true on first open', shows: 'Calm loading notice "Loading conversation…"', fixtureProps: acProps({ loading: true }) },
		{ name: 'error', when: 'loadError carries a load failure message', shows: 'Visible error notice with plain wording', fixtureProps: acProps({ loadError: 'Could not load this conversation.' }) },
		{ name: 'disabled', notApplicable: 'Locked browser state is covered by privacyLocked.' },
		{ name: 'offline', notApplicable: 'Offline connectivity is owned by HubPagesShell.' },
		{ name: 'pending approval', notApplicable: 'Question approval uses AskAnswerForm inside chat.' }
	];
}

export function normalizeAgentChatPlan<T extends NormalizablePlan>(plan: T): { changed: boolean } {
	if (!isAgentChatTarget(plan.target)) return { changed: false };
	const canonStates = agentChatStates();
	const statesChanged = JSON.stringify(plan.states) !== JSON.stringify(canonStates);
	if (statesChanged) plan.states = canonStates;
	return { changed: statesChanged };
}
