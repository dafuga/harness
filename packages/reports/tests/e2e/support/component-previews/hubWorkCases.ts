import { text } from './shared';
import type { PreviewCases } from './shared';

export const hubAddButtonUnits = new Set([
	'hub.component.planning-collaboration-hub-tasks-new-task-button',
	'hub.component.shared-primitives-add-button'
]);

export function hubAddButtonIsOmitted(id: string, width: number | undefined) {
	return hubAddButtonUnits.has(id) && width !== undefined && width <= 600;
}

const hubNavigation = [
	{ label: 'Home', href: '/', active: true },
	{ label: 'Tasks', href: '/tracker-overview', count: '3', tone: 'error' },
	{ label: 'Reminders', href: '/tracker-overview', count: '2', tone: 'primary' },
	{ label: 'Agents', href: '/devices' }
];
const childContent = text('<p>Child content</p>');
const blockersFilterPreview = {
	groupLabel: 'Blocker type',
	filters: ['All', 'Decision', 'Cost', 'Access', 'Waiting', 'Person', 'Technical'].map((label) => ({
		label,
		selected: label === 'All'
	}))
};
const pageHeaderToolbarPreview = {
	title: 'Requests',
	leading: text('<button type="button">Done</button>'),
	actions: text('<button type="button" aria-label="Refresh requests">Refresh</button>')
};
const blockersHeaderPreview = {
	eyebrow: 'Blockers',
	title: '8 blockers',
	summary: '3 need you · 2 wait on another item · duplicates merged'
};
const taskDetailHeaderPreview = {
	statusLine: 'Delta · started 14:05',
	badge: 'Needs you',
	title: 'Ship the Delta importer'
};
const rowListPreview = {
	rows: [
		{ title: 'Check the importer', meta: 'Asked 12 min ago', status: 'Needs you', tone: 'need' },
		{ title: 'Map the customer fields', meta: 'Started 14:31', status: 'Running', tone: 'run' },
		{ title: 'Review the importer', meta: 'After the mapping', status: 'Queued', tone: 'grey' }
	]
};

export function hubWorkCases(): PreviewCases {
	return {
		'hub.component.planning-collaboration-hub-blockers-blocker-type-filter': blockersFilterPreview,
		'hub.component.planning-collaboration-hub-blockers-page-header': blockersHeaderPreview,
		'hub.component.planning-collaboration-hub-task-detail-task-header': taskDetailHeaderPreview,
		'hub.component.planning-collaboration-hub-tasks-new-task-button': { label: 'New task' },
		'hub.component.planning-collaboration-hub-work-dialog-show-done-toggle': { text: 'Show done' },
		'hub.component.shared-primitives-add-button': { label: 'New task' },
		'hub.component.shared-primitives-answer-action': { label: 'Answer' },
		'hub.component.shared-primitives-attention-badge': { text: '1 needs you' },
		'hub.component.shared-primitives-card-frame': { appearance: 'card', children: childContent },
		'hub.component.shared-primitives-close-icon-button': { label: 'Close' },
		'hub.component.shared-primitives-dialog-frame': {
			title: 'Scheduled tasks',
			summary: '6 upcoming · 5 routines',
			scheduleLabel: 'Schedule',
			closeLabel: 'Close',
			children: childContent
		},
		'hub.component.shared-primitives-done-filter-toggle': { text: 'Show done' },
		'hub.component.shared-primitives-due-time-badge': { text: 'in 25m' },
		'hub.component.shared-primitives-duplicate-count-tag': { text: '2 duplicates merged' },
		'hub.component.shared-primitives-filter-option-button': { label: 'All', selected: true },
		'hub.component.shared-primitives-filter-pill': {
			label: 'All projects',
			count: 17,
			selected: true
		},
		'hub.component.shared-primitives-history-entry-row': {
			entries: [
				{ time: '14:05', text: 'You asked for this task in chat' },
				{ time: '14:07', text: 'The session started 4 subsessions' },
				{ time: '14:39', text: 'Check the importer on staging asked a question' }
			]
		},
		'hub.component.shared-primitives-initials-avatar': { initials: 'HC' },
		'hub.component.shared-primitives-label-value-pair': {
			label: '14:05',
			value: 'You asked for this task in chat'
		},
		'hub.component.shared-primitives-page-header': {
			title: 'Scheduled tasks',
			subtitle: '6 upcoming · 5 routines'
		},
		'hub.component.shared-primitives-page-header-toolbar': pageHeaderToolbarPreview,
		'hub.component.shared-primitives-phone-tab-bar': {
			items: [...hubNavigation, { label: 'More' }]
		},
		'hub.component.shared-primitives-project-header-card': {
			name: 'Harness',
			openText: '8 open',
			attentionText: '1 needs you'
		},
		'hub.component.shared-primitives-row-list': rowListPreview,
		'hub.component.shared-primitives-schedule-button': { label: 'Schedule' },
		'hub.component.shared-primitives-search-input': { label: 'Search tasks' },
		'hub.component.shared-primitives-section-heading': { label: 'Your decision · 2' },
		'hub.component.shared-primitives-sidebar': {
			brand: 'Harness Hub',
			items: [
				...hubNavigation,
				{ label: 'Projects', href: '/projects' },
				{ label: 'Scheduled', href: '/tracker-overview' },
				{ label: 'Plans', href: '/projects' }
			],
			settings: { label: 'Settings', href: '/settings' },
			children: childContent
		},
		'hub.component.shared-primitives-status-chip': { text: 'Needs you' },
		'hub.component.shared-primitives-work-item-row': {
			title: 'Nudge real-call tests on staging',
			meta: 'Nudge · Grok Bot · In progress',
			due: 'in 25m'
		}
	};
}
