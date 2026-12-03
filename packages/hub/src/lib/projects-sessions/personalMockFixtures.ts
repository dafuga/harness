// @harness-uid u_xtiej5rgw5
import type {
	DraftStatus,
	PersonalAgent,
	PersonalDraft,
	PersonalStoreState
} from './personalMockStore.types';

/** Fixed clock for every fixture timestamp, so mock output is identical on each run. */
export const personalMockClock = '2026-11-30T10:00:00.000Z';

export const personalDraftId = (n: number) =>
	`6f1c2a3e-8b4d-4c2a-9e1f-${String(n).padStart(12, '0')}`;

/** Fresh, deterministic PR 632 fixture state. Every call returns new objects. */
export function createPersonalFixtureState(): PersonalStoreState {
	return {
		scope: 'both',
		agents: agents(),
		drafts: drafts(),
		replyTasks: replyTasks(),
		reminders: [
			{
				id: 'rem-garage',
				title: 'Confirm the garage door appointment',
				dueAt: personalMockClock,
				scope: 'personal'
			},
			{
				id: 'rem-atlas',
				title: 'Review Atlas release notes',
				dueAt: '2026-11-30T17:00:00.000Z',
				scope: 'work'
			}
		],
		calendarItems: calendarItems(),
		chess: {
			agentId: 'dad',
			// After 1.d4 d5 2.c4 Nf6 3.Nc3 Bf5, White to move on move 4.
			fen: 'rn1qkb1r/ppp1pppp/5n2/3p1b2/2PP4/2N5/PP2PPPP/R1BQKBNR w KQkq - 3 4',
			lastMove: { from: 'c8', to: 'f5', san: '3...Bf5' }
		},
		deliveries: [],
		sequence: 3
	};
}

function agents(): PersonalAgent[] {
	return [
		person('dad', 'Dad', ['iMessage']),
		person('uncle-henri', 'Uncle Henri', ['iMessage']),
		{
			id: 'family',
			name: 'Family',
			kind: 'agent',
			scope: 'personal',
			follows: ['Dad', 'Uncle Henri', 'Camille'],
			tools: ['Calendar', 'Messages'],
			channels: ['iMessage', 'Gmail']
		},
		{
			id: 'chores',
			name: 'Chores',
			kind: 'agent',
			scope: 'personal',
			follows: [],
			tools: ['Reminders'],
			channels: []
		},
		work('chief-of-staff', 'Chief of Staff'),
		work('atlas', 'Atlas'),
		work('birch', 'Birch'),
		work('cedar', 'Cedar'),
		work('delta', 'Delta')
	];
}

function calendarItems() {
	return [
		{
			id: 'cal-dentist',
			title: 'Dentist for Sam',
			startsAt: '2026-11-30T15:00:00.000Z',
			scope: 'personal' as const
		},
		{
			id: 'cal-sprint',
			title: 'Atlas sprint review',
			startsAt: '2026-12-02T09:30:00.000Z',
			scope: 'work' as const
		},
		{
			id: 'cal-dinner',
			title: 'Family dinner at Dad’s',
			startsAt: '2026-12-14T18:00:00.000Z',
			scope: 'personal' as const
		}
	];
}

function drafts(): PersonalDraft[] {
	return [
		card({
			n: 1,
			agentId: 'family',
			channel: 'iMessage',
			to: 'Camille',
			body: 'Yes, January works for us. We will confirm dates by Friday.',
			replyTaskId: 'task-camille'
		}),
		card({
			n: 2,
			agentId: 'chores',
			channel: 'Gmail',
			to: 'garage@lemaire.example',
			body: 'Thanks, the garage door appointment works for Tuesday morning.',
			replyTaskId: 'task-garage'
		}),
		card({
			n: 3,
			agentId: 'uncle-henri',
			channel: 'iMessage',
			to: 'Uncle Henri',
			body: 'Sunday lunch sounds great. See you at noon.',
			replyTaskId: 'task-henri',
			status: 'failed',
			failureReason: 'Not sent: your Mac was offline. Nothing was delivered.'
		})
	];
}

function replyTasks() {
	return [
		{
			id: 'task-camille',
			title: 'Reply to Camille about the January visit',
			agentId: 'family',
			column: 'todo' as const,
			draftId: personalDraftId(1)
		},
		{
			id: 'task-garage',
			title: 'Reply to Garage Lemaire about Tuesday',
			agentId: 'chores',
			column: 'todo' as const,
			draftId: personalDraftId(2)
		},
		{
			id: 'task-henri',
			title: 'Reply to Uncle Henri about Sunday lunch',
			agentId: 'uncle-henri',
			column: 'todo' as const,
			draftId: personalDraftId(3)
		}
	];
}

function card(input: {
	n: number;
	agentId: string;
	channel: string;
	to: string;
	body: string;
	replyTaskId: string;
	status?: DraftStatus;
	failureReason?: string;
}): PersonalDraft {
	const history: PersonalDraft['history'] = [{ at: personalMockClock, kind: 'created' }];
	if (input.status === 'failed') history.push({ at: personalMockClock, kind: 'failed' });
	return {
		id: personalDraftId(input.n),
		revision: 1,
		agentId: input.agentId,
		channel: input.channel,
		to: input.to,
		body: input.body,
		originalBody: input.body,
		status: input.status ?? 'draft',
		editedByUser: false,
		replyTaskId: input.replyTaskId,
		failureReason: input.failureReason ?? null,
		receipt: null,
		history
	};
}

function person(id: string, name: string, channels: string[]): PersonalAgent {
	return { id, name, kind: 'person', scope: 'personal', follows: [], tools: [], channels };
}

function work(id: string, name: string): PersonalAgent {
	return { id, name, kind: 'agent', scope: 'work', follows: [], tools: [], channels: [] };
}
