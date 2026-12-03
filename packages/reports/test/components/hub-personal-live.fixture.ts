import type { HomeView } from '../../src/components/projects-sessions/hub-home/hubHomeView.types';
import type { PersonalWorkspaceSnapshot } from '../../src/components/projects-sessions/hub-home/hubPersonalWorkspace.types';
import { view } from './hub-personal-workspace.fixture';

const at = '2026-12-01T12:00:00.000Z';
const makeProject = (agent: string, area: 'work' | 'personal', blocked: number) =>
	Object.assign(
		{
			agent,
			running: 1,
			counts: { open: 1, in_progress: 1, blocked, done: 0 },
			rows: [],
			updatedAt: at
		},
		{ area }
	);

export const liveView: HomeView = {
	...view,
	agents: [
		...view.agents!,
		Object.assign(
			{ ...view.agents![0], id: 'personal', name: 'Personal', task: 'Renew passport' },
			{ area: 'personal' as const }
		)
	],
	openAsks: [
		...view.openAsks,
		Object.assign(
			{
				...view.openAsks[0],
				itemId: 'p-ask',
				agentId: 'personal',
				agentName: 'Personal',
				title: 'Book trip'
			},
			{ area: 'personal' as const }
		)
	],
	computers: {
		linked: 1,
		answered: 1,
		snapshot: {
			overview: { status: 'unavailable' },
			agents: [],
			plans: [],
			scheduled: [],
			providers: { routines: null, quota: null },
			liveOverview: {
				readAt: at,
				projects: [makeProject('harness', 'work', 2), makeProject('personal', 'personal', 3)],
				machines: [],
				hiddenRuns: 0,
				omittedRows: 0,
				board: {
					cards: [
						Object.assign(
							{
								column: 'blocked' as const,
								project: 'personal',
								due: '2026-12-09T09:00:00.000Z',
								row: {
									key: 'p-1',
									itemId: 'p-1',
									title: 'Renew passport',
									state: 'blocked' as const,
									outcome: null,
									status: 'blocked' as const,
									stage: null,
									now: null,
									owner: null,
									computer: null,
									model: null,
									startedAt: null,
									updatedAt: at
								}
							},
							{ area: 'personal' as const }
						)
					],
					counts: [{ project: 'personal', todo: 0, progress: 0, blocked: 1, done: 0 }]
				}
			}
		}
	}
};

export const livePersonal: PersonalWorkspaceSnapshot = {
	mock: false,
	scope: 'personal',
	agents: [],
	drafts: [],
	replyTasks: [],
	reminders: [],
	calendarItems: [],
	chess: null
};
