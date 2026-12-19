import type { DuetTaskItem } from './duetTasks.types';

export const duetTasksExample: DuetTaskItem[] = [
	{
		id: 'demo-1',
		title: 'Approve Duet Tasks rollout',
		summary: 'Enable the shared Duet Tasks layout across iPhone, Mac app, and web.',
		scope: 'work',
		section: 'important',
		state: 'needs-input',
		stateLabel: 'Needs input',
		modelLabel: 'Opus 5.5 · planned',
		nextStep: 'Ship tonight or wait for Monday?',
		timeLabel: '4m',
		updatedLabel: 'Updated 4m ago',
		options: [
			{
				id: 'opt-both',
				label: 'Ship mobile and desktop',
				explanation: 'Use the shared Duet layout across iPhone, Mac app, and web.',
				recommended: true
			},
			{
				id: 'opt-wait',
				label: 'Wait for Monday',
				explanation: 'Keep current layout over the weekend and ask again Monday at 09:00.'
			}
		],
		steps: [
			{ id: 's1', label: 'Added shared Duet dark tokens', status: 'done' },
			{ id: 's2', label: 'Built shared Duet components', status: 'done' },
			{
				id: 's3',
				label: 'Verify desktop split and phone layout',
				status: 'current',
				detail: 'Captured 1440px and 390px dark previews'
			}
		],
		messages: [
			{
				id: 'm1',
				sender: 'user',
				author: 'Sam',
				text: 'Keep the Work / Personal / Both switch at the top.',
				time: '5m ago'
			},
			{
				id: 'm2',
				sender: 'agent',
				author: 'Harness',
				text: 'Done. The scope bar stays at the top and Settings can toggle one unified list.',
				time: '2m ago'
			}
		]
	},
	{
		id: 'demo-2',
		title: 'Review Explore dark screenshots',
		summary: 'Confirm every Explore gallery thumbnail renders cleanly in dark mode.',
		scope: 'work',
		section: 'important',
		state: 'ready',
		stateLabel: 'Ready for you',
		nextStep: 'Tap Done when verified',
		timeLabel: '12m',
		updatedLabel: 'Updated 12m ago'
	},
	{
		id: 'demo-3',
		title: 'Rebuild Atlas search page for speed',
		summary: 'The new page loads fast on Wi-Fi. Checking results on a slow mobile connection.',
		scope: 'work',
		section: 'important',
		state: 'working',
		stateLabel: 'Working',
		modelLabel: 'Gemini Neon · running',
		nextStep: 'Check results on a slow phone connection',
		timeLabel: '2m',
		updatedLabel: 'Updated 2m ago',
		steps: [
			{ id: 'a1', label: 'Profiled search query latency', status: 'done' },
			{ id: 'a2', label: 'Cached popular filter presets', status: 'done' },
			{
				id: 'a3',
				label: 'Check results on a slow phone connection',
				status: 'current',
				detail: 'Results now show in 0.6 seconds, down from 3.1.'
			}
		],
		messages: [
			{
				id: 'am1',
				sender: 'agent',
				author: 'Chief of Staff',
				text: 'Filters stay put and going back preserves your selection.',
				time: '1m ago'
			}
		]
	},
	{
		id: 'demo-4',
		title: 'Confirm dentist appointment',
		summary: 'Tuesday at 15:30 is open on the personal calendar.',
		scope: 'personal',
		section: 'important',
		state: 'ready',
		stateLabel: 'Ready for you',
		nextStep: 'Tuesday at 15:30 is free',
		timeLabel: '25m',
		updatedLabel: 'Updated 25m ago'
	},
	{
		id: 'demo-5',
		title: 'Renew Cedar staging certificate',
		summary: 'Waiting on updated domain verification token.',
		scope: 'work',
		section: 'important',
		state: 'waiting',
		stateLabel: 'To do',
		modelLabel: 'Astra · planned',
		canDone: false,
		nextStep: 'Waiting on Cedar support · new sign-in link',
		timeLabel: '1h',
		updatedLabel: 'Updated 1h ago'
	}
];
