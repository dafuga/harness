import {
	catalogCommits,
	catalogCommitStates,
	catalogDiffSingle,
	catalogDiffRange,
	catalogBuildBadges,
	catalogBuildProgressCard
} from '../../../reports/tests/e2e/support/component-previews/commitBuildFixtures';
import { createRawSnippet } from 'svelte';
import * as fixtures from './componentFixtureData';
const title = 'Review the sample release';
const item = {
	id: 'demo',
	title,
	project: 'Atlas',
	status: 'Active',
	time: '10:30',
	summary: 'Review the build on both devices.'
};
const agent = { id: 'ada', name: 'Ada', status: 'active', tasks: [], activity: [], messages: [] };
const plan = {
	...item,
	steps: [],
	phases: [],
	sessions: [],
	artifacts: [],
	tasks: [],
	progress: { done: 1, total: 3 }
};
const date = '2026-12-21';
const platform = { id: 'web', status: 'Ready', name: 'Web', label: 'Web', available: true };
const children = createRawSnippet(() => ({ render: () => '<span>Sample release</span>' }));
const action = () => {};
const review = { images: [], messages: [], threads: [], comments: [], pictures: [], versions: [] };
const options: Record<string, object> = {
	BuildBadge: { data: catalogBuildBadges[0] },
	BuildProgress: { data: catalogBuildProgressCard },
	CommitBadge: catalogCommitStates[0]!,
	CommitDiffView: { data: catalogDiffSingle },
	HistoryList: { commits: catalogCommits, title: 'History' },
	LabelOverlayToggle: { labelsOn: false, onToggle: action },
	PartInspectorSheet: {
		part: { ...item, name: 'TasksPage', kind: 'page', category: 'Pages' },
		onClose: action
	},
	PlatformPicker: { projectName: 'Atlas', platforms: [platform], onToggleOpen: action },
	PartDetailSheet: { part: { ...item, category: 'Pages' }, projectId: 'atlas', onClose: action },
	AppShell: { activePage: 'tasks', scope: 'work', alerts: [], children },
	PageHeader: {
		title: 'Good morning, Daniel',
		summary: '8 tasks need you · 2 reminders due · 4 running'
	},
	SearchWindow: { ...fixtures.searchWindowFixture, onClose: action },
	ScopeSwitch: { value: 'both', iconsOnly: true, onChange: action },
	DetailPanel: { title, children, onClose: action },
	ListRow: {
		title: 'Follow up on the access application',
		quietLine: 'Due now · Greymass',
		dotColor: 'warn',
		buttons: [{ label: 'Snooze' }, { label: 'Done', tone: 'ok' }],
		buttonTapped: action
	},
	ListGroup: { title: 'Active', children },
	NumberTile: { id: 'tasks', label: 'Open tasks', number: 3, open: action },
	StatusLabel: { state: 'ready', label: 'Online' },
	UndoMessage: { message: 'Marked done', undo: action },
	EmptyMessage: {
		title: 'Nothing to do',
		text: 'New tasks and reminders will show here.'
	},
	TaskCard: { ...item, open: action },
	TaskBoard: { columns: [{ id: 'active', label: 'Active', tasks: [item] }] },
	StepList: { steps: [{ ...item, done: false }] },
	ChoiceList: {
		choices: [
			{ id: 'phone', label: 'Phone' },
			{ id: 'desktop', label: 'Desktop' }
		]
	},
	DraftCard: {
		draft: {
			...item,
			status: 'draft',
			delivery: 'idle',
			revision: 1,
			message: {
				account: 'Ada',
				channel: 'gmail',
				to: ['team@example.invalid'],
				cc: [],
				body: title
			}
		}
	},
	ImageCard: { title, caption: 'Atlas' },
	WayfinderMap: { plan },
	TimelineCard: {
		plan: {
			...plan,
			planning: {
				artifacts: {
					build: {
						links: [
							{
								url:
									location.origin +
									'/api/timelines/' +
									'a'.repeat(64) +
									'?projectId=11111111-1111-4111-8111-111111111111&commit=' +
									'b'.repeat(40)
							}
						]
					}
				}
			}
		}
	},
	TimelinePlayer: { scenes: [] },
	ScreenGallery: { pictures: [{ url: 'https://example.com/desktop.png', label: 'Desktop view' }] },
	ChatWindow: {
		agent,
		agents: [agent],
		scope: 'work',
		view: { messages: [], threads: [] },
		actions: {}
	},
	MessageBubble: { from: 'user', author: 'Ada', text: title, time: '10:30' },
	MessageBox: { label: 'Message', placeholder: 'Write a message', action: 'Send' },
	NotificationList: { alerts: [] },
	QuotaMeter: fixtures.quotaMeterFixture,
	AgentCard: {
		agent: {
			id: 'chief',
			name: 'Chief of Staff',
			status: { label: 'ready', tone: 'ready' },
			activity: 'Sorting 4 decisions for you',
			followsLabel: 'daniel-primary-mbp'
		},
		source: { model: 'claude-opus-5-5', machine: 'daniel-primary-mbp', state: 'ready' },
		chat: action
	},
	ScheduleCalendar: {
		model: {
			heading: 'December 2026',
			today: date,
			selected: date,
			cells: [{ items: [], iso: date, day: 21, selected: true, count: 1 }]
		}
	},
	PlanCard: {
		card: {
			plan: {
				...plan,
				id: 'p6',
				title: 'Agree the shared parts for every Hub page',
				project: 'Harness',
				state: 'in-review',
				total: 9,
				done: 4
			},
			map: {
				itemId: 'p6',
				title: 'Agree the shared parts for every Hub page',
				url: 'https://github.com/example/hub/issues/42'
			},
			progress: {
				kind: 'map',
				draft: false,
				done: 4,
				total: 9,
				segments: ['done', 'done', 'done', 'done', 'working', 'working', 'you', 'open', 'open'],
				text: '4 of 9 tickets'
			},
			waiting: true,
			status: 'needs you',
			model: 'Opus 5.5',
			images: 0,
			prototypeReady: false,
			comments: 0
		},
		open: action
	},
	PartCard: { part: { ...item, category: 'Pages', name: 'TasksPage' } },
	PartContract: fixtures.projectExamples.PartContract,
	PageSpeed: fixtures.projectExamples.PageSpeed,
	CommentList: { review, draft: '' },
	AppWindow: { environments: [], project: 'Atlas' },
	BrowserBar: { project: 'Atlas', environments: [] },
	SettingRow: {
		name: 'Split work and personal',
		help: 'Show the work and personal icons beside search.',
		value: true,
		changed: action
	},
	VaultRequest: {
		request: {
			id: '11111111-1111-4111-8111-111111111111',
			who: 'Architect',
			what: 'GitHub sign-in for repository checks',
			broker: 'daniel-primary-mbp',
			duration: 'One use, ends in 15 minutes',
			reason: 'Sign in once to read check results for the Harness repository',
			code: '482910',
			expiresAt: 1797847800000,
			status: 'waiting'
		},
		now: 1797847200000,
		verifiedDevice: true,
		decisionReady: true,
		onApprove: action,
		onDeny: action,
		onTakeOver: action
	},
	SecretForm: {
		requirement: {
			id: 'sec-card',
			kind: 'card',
			label: 'Add a credit card for the test phone number',
			site: 'https://billing.example.test',
			accountHint: 'Sample Person',
			reason: 'Nudge Maintainer filled in what it already knew. Only you add the card details.'
		},
		verifiedDevice: true,
		onSave: action,
		onScanCard: action
	},
	SecureBrowser: {
		site: 'https://exam.example.test',
		timeLeft: '14m left',
		status: 'active',
		computerLabel: 'harbor-mbp-2',
		taskTitle: 'Exam booking site',
		onHandBack: action,
		onStop: action
	},
	SpeakButton: { text: title },
	CompareView: {
		projectName: 'Harness',
		projection: {
			projectId: 'harness',
			left: item,
			right: item,
			availableLeftPages: [],
			leftPageIndex: 0
		}
	},
	VersionPicker: {
		projectName: 'Atlas',
		options: { prototypeVersions: [], builds: [], environments: [] },
		activeTab: 'main'
	},
	PlatformCard: { p: platform, rows: [] },
	PlatformMatrix: { platforms: [platform], rows: [] },
	PlatformBadges: { platforms: fixtures.projectExamples.platforms, choose: action },
	CommentBadge: { count: 3 },
	SpotPicker: { projectId: 'atlas', partId: 'TasksPage', body: title }
};
export function propsFor(name: string, state: string) {
	if (name === 'PrototypeCanvas') return { review: fixtures.canvasReview(state), title: 'Home' };
	if (!options[name]) throw Error('Missing isolated fixture ' + name);
	const props = options[name];
	if (state.endsWith('-detail'))
		return {
			...props,
			part: {
				...item,
				category:
					state === 'factory-detail'
						? 'Factories'
						: state === 'component-detail'
							? 'Components'
							: 'Modules'
			}
		};
	if (state === 'labels-on') return { ...props, labelsOn: true };
	if (state === 'sheet-open') return { ...props, open: true };
	if (state === 'list') return { ...props, layout: 'list' };
	if (state === 'selected') return { ...props, selected: true };
	if (state === 'compare-open') {
		if (name === 'CommitDiffView') return { data: catalogDiffRange };
		if (name === 'HistoryList') return { ...props, comparing: true };
		return { ...props, sheetOpen: true };
	}
	return props;
}
