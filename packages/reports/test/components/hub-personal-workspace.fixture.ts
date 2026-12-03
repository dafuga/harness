import type { HomeView } from '../../src/components/projects-sessions/hub-home/hubHomeView.types';
import type {
	PersonalWorkspaceActions,
	PersonalWorkspaceSnapshot
} from '../../src/components/projects-sessions/hub-home/hubPersonalWorkspace.types';

const now = Date.parse('2026-12-01T12:00:00Z');

export const view: HomeView = {
	overview: null,
	agents: [
		{
			id: 'atlas',
			name: 'Atlas',
			state: 'needs-you',
			sessions: 1,
			tasks: [],
			subAgents: { sessions: 0, tasks: [] },
			itemId: 'item-1',
			task: 'Approve release',
			machine: 'mbp',
			model: 'claude',
			since: '2026-12-01T11:20:00Z',
			question: 'Approve the release?',
			messages: []
		}
	],
	openAsks: [
		{
			itemId: 'item-1',
			agentId: 'atlas',
			agentName: 'Atlas',
			title: 'Approve release',
			question: 'Approve?',
			options: [],
			since: '2026-12-01T11:20:00Z'
		}
	],
	reminders: [],
	controlled: [],
	plans: [],
	schedule: [],
	pastDue: [],
	quota: [],
	projects: [],
	projectsFailed: false,
	trackerProjects: null,
	projectSnapshots: {},
	work: [],
	owner: true,
	needsMac: false,
	linkedComputers: 2,
	connectMacHref: '/download',
	computers: null,
	trackerConnected: true,
	quotaConnected: true,
	now
};

export const personal: PersonalWorkspaceSnapshot = {
	mock: true,
	scope: 'both',
	agents: [
		{
			id: 'dad',
			name: 'Dad',
			kind: 'person',
			scope: 'personal',
			follows: ['Dad'],
			tools: ['imessage', 'email', 'calendar'],
			channels: ['Family chess']
		},
		{
			id: 'family',
			name: 'Family',
			kind: 'agent',
			scope: 'personal',
			follows: ['Camille', 'Claire'],
			tools: ['imessage'],
			channels: []
		}
	],
	drafts: [
		{
			id: '00000000-0000-4000-8000-000000000001',
			revision: 1,
			agentId: 'family',
			channel: 'imessage',
			to: 'Camille',
			body: 'The 9th works for us. I will book the train tonight.',
			originalBody: 'The 9th works for us. I will book the train tonight.',
			status: 'draft',
			editedByUser: false,
			replyTaskId: 'reply-camille',
			failureReason: null,
			receipt: null,
			history: [{ at: '2026-12-01T18:36:00Z', kind: 'created' }]
		}
	],
	replyTasks: [
		{
			id: 'reply-camille',
			title: 'Reply to Camille about the January visit',
			agentId: 'family',
			column: 'todo',
			draftId: '00000000-0000-4000-8000-000000000001'
		}
	],
	reminders: [
		{ id: 'rem-1', title: 'Renew parking permit', dueAt: '2026-12-01T09:00:00Z', scope: 'personal' }
	],
	calendarItems: [
		{ id: 'cal-1', title: 'Car service', startsAt: '2026-12-15T08:30:00Z', scope: 'personal' }
	],
	chess: {
		agentId: 'dad',
		fen: 'rnbqkbnr/pppppppp/8/5b2/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 4',
		lastMove: { from: 'c8', to: 'f5', san: '3…Bf5' }
	}
};

export const actions: PersonalWorkspaceActions = {
	setScope: async () => {},
	createAgent: async () => {},
	addTool: async () => {},
	addChannel: async () => {},
	removeChannel: async () => {},
	sendChat: async () => {},
	editDraft: async () => {},
	sendDraft: async () => {},
	discardDraft: async () => {}
};

/** What a signed-in person gets today: no mock, and nothing stored for personal agents. */
export const livePersonal: PersonalWorkspaceSnapshot = {
	mock: false,
	scope: 'both',
	agents: [],
	drafts: [],
	replyTasks: [],
	reminders: [],
	calendarItems: [],
	chess: null
};

/** A surface that can keep the switch and act on drafts, and nothing else. */
export const liveActions: PersonalWorkspaceActions = {
	setScope: async () => {},
	editDraft: async () => {},
	sendDraft: async () => {},
	discardDraft: async () => {}
};

const sent = { id: 'r1', status: 'sent' as const, messageId: 'm1' };

/** The props every workspace render needs besides the personal snapshot and its actions. */
export const shellProps = {
	view,
	open: () => {},
	send: async () => sent,
	receipt: async () => sent
};
