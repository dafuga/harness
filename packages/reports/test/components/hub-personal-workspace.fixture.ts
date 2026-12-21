import { SvelteMap } from 'svelte/reactivity';
import {
	readTaskPreferences,
	saveTaskPreferences
} from '../../src/lib/projects-sessions/hub-home/SettingsFactory';
import type { homeCosChat } from '../../src/components/projects-sessions/hub-home/hubHomeChatContext.svelte';
import type { HomeLiveOverview } from '../../src/lib/projects-sessions/hub-home/homeLive.types';
import type { MapSummary } from '../../src/lib/projects-sessions/hub-home/PlansFactory';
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

const actions: PersonalWorkspaceActions = {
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

const receipt = async () => ({ id: 'r1', status: 'sent' as const, messageId: 'm1' });
export const taskPreferences = { read: readTaskPreferences, save: saveTaskPreferences };

export const sharedProps = {
	view,
	personal,
	actions,
	open: () => {},
	send: receipt,
	receipt,
	taskPreferences
};

export const native: HomeView['native'] = {
	projects: null,
	openProject: () => {},
	projectBusy: false,
	notices: []
};

export function openOwnerChat(): NonNullable<ReturnType<typeof homeCosChat>> {
	const rejectWrite = () => {
		throw new Error('Unexpected draft action');
	};
	return {
		target: { trigger: {} as HTMLElement },
		answers: new SvelteMap(),
		open() {},
		openAsk() {},
		close() {},
		outgoing: {
			unavailable: false,
			actions: {
				drafts: [
					{
						id: 'owner-draft',
						revision: 3,
						status: 'draft',
						delivery: 'idle',
						message: {
							channel: 'gmail',
							account: 'owner@example.test',
							to: ['review@example.test'],
							cc: [],
							body: 'Review the revised agenda'
						}
					}
				],
				send: rejectWrite,
				discard: rejectWrite,
				edit: rejectWrite
			}
		}
	};
}

/** A live overview whose work rows carry the given Wayfinder maps, as a linked Mac reports them. */
export function overviewWithMaps(maps: readonly MapSummary[]): HomeLiveOverview {
	const rows = maps.map(({ itemId, title, url, progress }) => ({
		itemId,
		title,
		map: url,
		mapProgress: progress
	}));
	const overview = {
		readAt: '',
		machines: [],
		hiddenRuns: 0,
		omittedRows: 0,
		projects: [{ rows }]
	};
	return overview as unknown as HomeLiveOverview;
}
