// @harness-uid u_kw7hf3onif
import type {
	HomeAgent,
	HomeAgentState,
	HomeMessage,
	HomeOpenAsk
} from '../../../../packages/reports/src/lib/projects-sessions/hub-home/hubHome.types';
import type {
	ChiefWidgetScenario,
	ChiefWidgetStateId,
	ChiefWidgetViewport
} from './chiefWidget.types';

const DESKTOP: ChiefWidgetViewport = { device: 'desktop', width: 1440, height: 900, modal: false };
const PHONE: ChiefWidgetViewport = { device: 'phone', width: 390, height: 844, modal: true };
const BASE_TIME = '2026-12-13T17:00:00.000Z';

const BASE_MESSAGES: HomeMessage[] = [
	{
		id: 'msg-1',
		from: 'agent',
		text: 'Ready to coordinate Hub tasks and shell runs.',
		at: BASE_TIME,
		status: 'acknowledged'
	}
];

const UNREAD_ASK: HomeOpenAsk = {
	itemId: 'ask-cos-1',
	agentId: 'cos',
	agentName: 'Chief of Staff',
	title: 'Confirm shell rollout',
	question: 'Enable the separate Chief of Staff shell widget?',
	options: [
		{ label: 'Enable now', effect: 'Activates ChiefWidget in HubShellHost', recommended: true },
		{ label: 'Keep dock', effect: 'Keeps HubAgentDock active' }
	],
	since: BASE_TIME
};

function chiefAgent(
	state: HomeAgentState,
	overrides: Partial<HomeAgent> = {}
): HomeAgent {
	return {
		id: 'cos',
		name: 'Chief of Staff',
		state,
		sessions: state === 'working' ? 1 : 0,
		tasks: state === 'working' ? [{ itemId: 'cos', title: 'Drafting reply', machine: 'mac' }] : [],
		subAgents: { sessions: 0, tasks: [] },
		itemId: 'cos',
		task: state === 'offline' ? 'Mac unreachable' : 'Coordinating Hub',
		machine: state === 'offline' ? null : 'mac',
		model: 'claude-sonnet-5-5',
		since: BASE_TIME,
		question: state === 'needs-you' ? UNREAD_ASK.question : null,
		messages: BASE_MESSAGES,
		...overrides
	};
}

interface ScenarioSpec {
	id: ChiefWidgetStateId;
	title: string;
	viewport?: ChiefWidgetViewport;
	isOpen: boolean;
	agentState: HomeAgentState;
	draft?: string;
	pending?: boolean;
	streaming?: boolean;
	unreadCount?: number;
	openAsks?: HomeOpenAsk[];
	messages?: HomeMessage[];
	receipt?: ChiefWidgetScenario['contract']['receipt'];
	feedback?: string;
	lastInput?: ChiefWidgetScenario['contract']['lastInput'];
	itemContext?: ChiefWidgetScenario['contract']['itemContext'];
	askId?: string;
	assertions: string[];
}

function buildScenario(spec: ScenarioSpec): ChiefWidgetScenario {
	const openAsks = spec.openAsks ?? [];
	const messages = spec.messages ?? BASE_MESSAGES;
	const agent = chiefAgent(spec.agentState, { messages });
	return {
		id: spec.id,
		title: spec.title,
		viewport: spec.viewport ?? DESKTOP,
		capture: 'element',
		maxHorizontalOverflowPx: 0,
		minTouchTargetPx: 44,
		contract: {
			isOpen: spec.isOpen,
			view: spec.isOpen ? { name: 'chat', agentId: 'cos' } : { name: 'list' },
			agentState: spec.agentState,
			source: { agents: [agent], asks: openAsks.length ? [agent] : [], openAsks },
			itemContext: spec.itemContext,
			askId: spec.askId,
			draft: spec.draft ?? '',
			pending: spec.pending ?? false,
			streaming: spec.streaming ?? false,
			unreadCount: spec.unreadCount ?? openAsks.length,
			receipt: spec.receipt,
			feedback: spec.feedback,
			lastInput: spec.lastInput,
			messages,
			openAsks
		},
		assertions: spec.assertions
	};
}

/** All nine planned Chief of Staff widget states for design, build and TestFactory. */
export const CHIEF_WIDGET_SCENARIOS: readonly ChiefWidgetScenario[] = [
	buildScenario({
		id: 'closed',
		title: 'Closed launcher bar on desktop shell',
		isOpen: false,
		agentState: 'idle',
		assertions: ['Launcher button visible without covering content', 'Dialog is closed']
	}),
	buildScenario({
		id: 'open',
		title: 'Open Chief of Staff overlay on desktop',
		isOpen: true,
		agentState: 'idle',
		assertions: ['Non-modal bottom-right dialog open', 'Composer ready and launcher hidden']
	}),
	buildScenario({
		id: 'typing',
		title: 'Typing message with attached HomeCosChatContext item',
		isOpen: true,
		agentState: 'idle',
		draft: 'Check the build queue',
		itemContext: { id: 'it-42', title: 'Build queue', details: 'Tracker · mac' },
		assertions: ['Send button enabled', 'Attached item suffix reserved in composer']
	}),
	buildScenario({
		id: 'sending',
		title: 'Sending message with queued receipt',
		isOpen: true,
		agentState: 'working',
		draft: 'Check the build queue',
		pending: true,
		receipt: { id: 'chat-1', status: 'queued' },
		feedback: 'Queued for Tracker',
		lastInput: {
			id: 'chat-1',
			agentId: 'cos',
			itemId: 'cos',
			kind: 'message',
			question: null,
			text: 'Check the build queue'
		},
		assertions: ['Send button disabled while pending', 'Quiet status shows Queued for Tracker']
	}),
	buildScenario({
		id: 'streaming',
		title: 'Streaming active Chief of Staff response',
		isOpen: true,
		agentState: 'working',
		streaming: true,
		messages: [
			...BASE_MESSAGES,
			{ id: 'msg-2', from: 'you', text: 'Check the build queue', at: BASE_TIME, status: 'delivered' },
			{ id: 'msg-3', from: 'agent', text: 'Reviewing 2 active runs…', at: BASE_TIME }
		],
		assertions: ['Working indicator active', 'Streaming message visible in thread']
	}),
	buildScenario({
		id: 'error',
		title: 'Refused message error state',
		isOpen: true,
		agentState: 'idle',
		draft: 'Retry command',
		receipt: { id: 'chat-2', status: 'refused' },
		feedback: 'Tracker did not accept the message.',
		assertions: ['Quiet role="status" error shown', 'Draft preserved for retry']
	}),
	buildScenario({
		id: 'offline',
		title: 'Offline linked computer state',
		isOpen: true,
		agentState: 'offline',
		feedback: 'Chief of Staff is offline.',
		assertions: ['Offline badge shown', 'Composer disabled or queued notice rendered']
	}),
	buildScenario({
		id: 'unread',
		title: 'Unread Chief of Staff question badge and open ask',
		isOpen: false,
		agentState: 'needs-you',
		unreadCount: 1,
		openAsks: [UNREAD_ASK],
		askId: UNREAD_ASK.itemId,
		assertions: ['Closed launcher shows 1 question pill', 'Needs-you tone applied']
	}),
	buildScenario({
		id: 'phone',
		title: 'Phone Chief of Staff full-screen modal sheet',
		viewport: PHONE,
		isOpen: true,
		agentState: 'needs-you',
		unreadCount: 1,
		openAsks: [UNREAD_ASK],
		askId: UNREAD_ASK.itemId,
		assertions: ['Modal dialog at 390x844', 'No horizontal overflow and >=44px touch targets']
	})
];
