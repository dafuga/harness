import type { DuetTaskItem } from './duetTasks.types';

export const duetTasksExample: DuetTaskItem[] = [
	{
		id: 'demo-1',
		title: 'Approve Duet Tasks rollout',
		summary: 'Enable Duet-style Tasks on both mobile and desktop.',
		scope: 'work',
		section: 'important',
		state: 'needs-input',
		stateLabel: 'Needs input',
		nextStep: 'Pick rollout scope',
		timeLabel: '3m',
		updatedLabel: 'Updated 3m ago',
		options: [
			{
				id: 'opt-both',
				label: 'Ship mobile and desktop',
				explanation: 'Use the shared Duet layout across iPhone, Mac app, and web.',
				recommended: true
			}
		],
		steps: [
			{ id: 's1', label: 'Added shared Duet tokens', status: 'done' },
			{ id: 's2', label: 'Build shared components', status: 'current', detail: 'Verifying layouts' }
		],
		messages: [
			{
				id: 'm1',
				sender: 'agent',
				author: 'Harness',
				text: 'Ready for review once checks settle.',
				time: '2m ago'
			}
		]
	},
	{
		id: 'demo-2',
		title: 'Review Explore dark screenshots',
		summary: 'Confirm all gallery thumbnails render in dark mode.',
		scope: 'work',
		section: 'important',
		state: 'ready',
		stateLabel: 'Ready for you',
		nextStep: 'Tap Done when verified',
		timeLabel: '12m',
		updatedLabel: 'Updated 12m ago'
	}
];
