import type { Page } from '../../../../test/support/browserTest';
import type { Review } from '../../../reports/src/lib/projects-sessions/hub-home/prototypeReview.types';

// Approved Projects examples from harness-hub-final/projects, revision 1797919839-2e0c.
export const projectExamples = {
	PartContract: {
		contract: {
			inputs: ['task', 'layout: card or row'],
			outputs: ['open', 'done', 'resume'],
			reads: [
				'Only its props. A component has no factory: the page gets the data from its factories.'
			],
			saves: ['Nothing. It asks the page.'],
			states: [],
			errors: []
		}
	},
	PageSpeed: {
		measurements: {
			sizeKB: 182,
			budgetKB: 300,
			loadSeconds: { Mac: 0.6, Web: 0.8, iPhone: 1.1 },
			changeSeconds: -0.1
		}
	},
	platforms: [
		{ id: 'ios', name: 'iOS' },
		{ id: 'macos', name: 'macOS' },
		{ id: 'web', name: 'Web' }
	]
};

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

export async function routePreviewReads(page: Page, platformData: Record<string, unknown>) {
	await page.route(
		/\/api\/hub-home\?page=(?:app|prototype|platforms)&operation=platforms&arg\.project=[\w-]+$/,
		(r) =>
			r.fulfill({
				json: {
					...platformData,
					projectId: new URL(r.request().url()).searchParams.get('arg.project') ?? 'harness'
				}
			})
	);
	await page.route(/\/api\/hub-home\?page=app&operation=built&arg\.project=[\w-]+$/, (r) =>
		r.fulfill({
			json: sampleBuiltFixture(
				new URL(r.request().url()).searchParams.get('arg.project') ?? 'harness'
			)
		})
	);
}

export function sampleBuiltFixture(project: string) {
	return {
		project,
		commit: '4be81d0',
		branch: 'main',
		totalParts: 10,
		builtParts: 10,
		connectedParts: 10,
		notConnectedParts: 0,
		percentBuilt: 100,
		matchPercent: 98,
		comparisonStatus: 'compared' as const,
		comparisonNote: null,
		parts: [
			{
				id: 'HomePage',
				kind: 'page' as const,
				group: 'hub-home',
				status: 'built-matching' as const,
				connected: true,
				connectionNote: null,
				build: null,
				matchPercent: 98,
				comparisonStatus: 'compared' as const,
				comparisonNote: null,
				percentBuilt: 100,
				builtParts: 10,
				totalParts: 10,
				stillToBuild: []
			}
		]
	};
}

// These are the published Home samples, independent of the comparison crops.
export function canvasReview(state: string): Review {
	const images = [
		{
			state: '2026-12-18-built',
			viewport: 'desktop',
			bytes: 38646,
			sha256: 'f95192746542dd3a3b746eba9ccbc6473f3da8821bb46bc51c8671d8dfa776f9'
		},
		{
			state: '2026-12-18-built',
			viewport: 'phone',
			bytes: 36413,
			sha256: '374dcbf8376300c63f7e909a4808670eeb11b1dd4e9d21a994bcba22f4da4703'
		}
	];
	return {
		images: state === 'empty' ? [] : images,
		messages: [],
		consumers: [],
		async image({ viewport }) {
			if (state === 'loading') return new Promise<string>(() => {});
			if (state === 'unavailable') throw Error('Home sample unavailable');
			return 'https://example.com/' + viewport + '.png';
		}
	};
}
