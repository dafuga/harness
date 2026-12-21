export const searchWindowFixture = {
	open: true,
	text: '',
	openedLast: [
		{
			id: 't1',
			kind: 'tasks' as const,
			title: 'Offline download stuck at 0 of 189 on iPhone',
			project: 'BuildFlexity',
			subtitle: 'Opus 5.5',
			route: '/tasks?item=t1'
		},
		{
			id: 't2',
			kind: 'tasks' as const,
			title: 'Your turn: chess with your uncle',
			project: 'Personal',
			subtitle: 'Gemini Neon',
			route: '/tasks?item=t2'
		},
		{
			id: 'p5',
			kind: 'plans' as const,
			title: 'Design ready: calendar for reminders and jobs',
			project: 'Harness',
			subtitle: 'Opus 5.5',
			route: '/plans?item=p5'
		},
		{
			id: 'p6',
			kind: 'plans' as const,
			title: 'Agree the shared parts for every Hub page',
			project: 'Harness',
			subtitle: 'Opus 5.5',
			route: '/plans?item=p6'
		},
		{
			id: 't5',
			kind: 'tasks' as const,
			title: 'Reply to Andriy on Slack',
			project: 'BuildFlexity',
			subtitle: 'Ember',
			route: '/tasks?item=t5'
		}
	]
};

export const quotaMeterFixture = {
	now: Date.parse('2026-11-21T22:35:00.000Z'),
	quota: (
		[
			['claude', 'Claude Code subscription', 62, 78],
			['codex', 'ChatGPT subscription', 18, 91],
			['gemini', 'Google Antigravity subscription', 88, 100],
			['meta', 'Meta Muse subscription', 72, 85]
		] as const
	).map(([provider, plan, weekly, session]) => ({
		id: provider,
		provider,
		plan,
		account: null,
		readAt: '2026-11-21T22:30:00.000Z',
		credits: null,
		history: [],
		agents: [],
		limits: [
			{ id: 'weekly', label: 'Weekly', left: weekly, resetsAt: '2026-11-22T22:30:00.000Z' },
			{ id: 'session', label: '5-hour', left: session, resetsAt: '2026-11-22T00:30:00.000Z' }
		]
	}))
};
