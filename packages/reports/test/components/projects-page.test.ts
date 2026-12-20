import ProjectsPage from '../../src/components/projects-sessions/hub-home/ProjectsPage.svelte';
import { view, native } from './hub-personal-workspace.fixture';
import { expect, test } from 'vitest';
import { render } from 'svelte/server';
import {
	explorerParts,
	partsWithWork,
	filterParts
} from '../../src/lib/projects-sessions/hub-home/ProjectsFactory';
import PartCard from '../../src/components/projects-sessions/hub-home/PartCard.svelte';

function parts(
	desktop: string,
	contract?: Parameters<typeof explorerParts>[0]['factories'][number]['contract']
) {
	return explorerParts({
		project: 'Harness',
		source: 'live',
		counts: { pages: 1, components: 0, factories: 1, completeFactories: 1 },
		pages: [
			{
				name: 'HomePage',
				kind: 'page',
				group: 'Hub',
				path: 'HomePage.svelte',
				status: 'Built',
				usedBy: ['AppShell'],
				screenshots: { desktop }
			}
		],
		components: [],
		factories: [
			{
				name: 'PlansFactory',
				status: 'Complete',
				summary: 'Build progress cards',
				stepCount: 3,
				group: 'hub-operations',
				usedBy: ['PlansPage'],
				contract
			}
		]
	});
}
test('search scopes results to the selected category, including factory summaries', () => {
	const rows = parts('');
	expect(filterParts(rows, 'Factories', '  PROGRESS ').map((row) => row.id)).toEqual([
		'PlansFactory'
	]);
	expect(filterParts(rows, 'Pages', 'progress')).toEqual([]);
	expect(filterParts(rows, 'Pages', 'home page')[0].id).toBe('HomePage');
});
test('cards show consumers and accept only local explorer screenshots', () => {
	const safe = '/api/explore/screenshot/home-page.png';
	const html = render(PartCard, { props: { part: parts(safe)[0] } }).body;
	expect(html).toContain(safe);
	expect(html).toContain('AppShell');
	for (const url of ['https://example.org/view.png', '/api/explore/screenshot/../private.png'])
		expect(parts(url)[0].image).toBeUndefined();
});

test('part details distinguish unpublished reads and writes from declared inputs and failures', () => {
	const contract = {
		inputs: ['planId'],
		outputs: ['steps'],
		states: ['ready'],
		errors: ['PLAN_GONE']
	};
	const part = parts('', contract)[1];
	expect(part.contract).toStrictEqual(contract);
	const html = render(PartCard, { props: { part } }).body;
	for (const text of [
		'Takes in',
		'planId',
		'Gives back',
		'steps',
		'Reads',
		'Saves',
		'Not published',
		'PLAN_GONE',
		'If something goes wrong'
	])
		expect(html).toContain(text);
});

test('explorer parts preserve published reads and saves, including an empty list', () => {
	const contract = {
		inputs: [],
		outputs: [],
		states: [],
		errors: [],
		reads: ['plans'],
		saves: []
	};
	const part = parts('', contract)[1];
	expect(part.contract?.reads).toEqual(['plans']);
	expect(part.contract?.saves).toEqual([]);
});

const projectDirectory: NonNullable<typeof view.projectDirectory> = [
	{ name: 'Orion', state: 'needs-you', needsYou: 2 },
	{ name: 'Atlas', state: 'quiet', needsYou: 0 }
];
function page(data: Partial<typeof view>, catalog = false) {
	return render(ProjectsPage, {
		props: {
			view: { ...view, ...data },
			overview: () => {},
			readExplorer: catalog ? async () => parts('') : undefined
		}
	}).body;
}
test('Projects keeps the published catalog first and lists real Tracker choices', () => {
	const html = page({ projectDirectory }, true);
	expect(html).toMatch(/aria-pressed="true"[^>]*>Harness<\/button>.*Orion.*Atlas/s);
	expect(html).toContain('Find a part');
	expect(html).not.toContain('Has work');
});
test('Projects shows only the selected Tracker overview and its reported work', () => {
	const card = {
		agent: 'Orion',
		state: 'needs-you' as const,
		liveSessions: 0,
		counts: { open: 3, in_progress: 1, blocked: 2, done: 4 },
		items: [],
		attention: null,
		blocked: null,
		milestone: null,
		updatedAt: ''
	};
	const overview = {
		status: 'ready' as const,
		projects: [{ ...card, agent: 'Elsewhere', counts: { ...card.counts, open: 99 } }, card],
		machines: [],
		liveSessions: 0
	};
	const html = page({ projectDirectory, overview });
	for (const label of [
		'Orion',
		'Overview',
		'Needs you',
		'2 need you',
		'3 open',
		'1 in progress',
		'2 blocked',
		'4 done'
	])
		expect(html).toContain(label);
	for (const label of ['Find a part', '99 open', 'No projects', 'Loading parts', 'Factories'])
		expect(html).not.toContain(label);
	const missing = page({ projectDirectory: projectDirectory.slice(1) });
	expect(missing).toContain('0 need you');
	expect(missing).not.toContain('0 open');
	expect(page({ overview })).toContain('99 open');
});
test('Projects keeps native IDs separate from a Tracker name even on collision', () => {
	const html = page({
		projectDirectory,
		native: { ...native!, projects: [{ id: 'Orion', name: 'Local', kind: 'local' }] }
	});
	expect(html).toContain('Open Local');
	expect(html).toContain('Orion');
	expect(html).not.toContain('2 need you');
});

test('Projects counts the selected shared snapshot with singular labels', () => {
	const projects: typeof view.projects = [
		{
			id: 'Orion',
			name: 'Shared',
			role: 'owner',
			ownerId: 'a',
			createdAt: '',
			sourceRepository: { id: 1, name: 'Shared', owner: 'a', private: true, installationId: 1 }
		}
	];
	const kinds = { page: 'pages', component: 'components', factory: 'functions' } as const;
	const entities: (typeof view.projectSnapshots)[string]['entities'] = Object.entries(kinds).map(
		([kind, category]) => ({
			kind,
			category,
			id: kind,
			title: kind,
			summary: '',
			verification: 'verified',
			changed: false,
			planned: false,
			hasPlan: false,
			lifecycle: null,
			verificationNote: '',
			latestVersion: null,
			approvedVersion: null,
			threadCount: 0,
			thumbnail: null
		})
	);
	const projectSnapshots: typeof view.projectSnapshots = {
		Orion: {
			entities,
			project: { name: 'Shared', root: '' },
			revision: { branch: 'main', commit: 'abc', tip: 'abc', atTip: true },
			branches: [],
			commits: [],
			writable: false
		}
	};
	const html = page({ projects, projectSnapshots, projectDirectory });
	expect(html).toContain('Shared · 1 page, 1 component, 1 factory');
	expect(html).toContain('Orion');
});

test('Has work narrows the chosen category and shows real counts', () => {
	const [home] = parts('');
	const work = new Map([['HomePage', { queued: 2, running: 1 }]]);
	const rows = partsWithWork([{ ...home, id: 'TasksPage' }, home], work);
	expect(filterParts(rows, 'Pages', '', true)).toEqual([rows[0]]);
	const html = render(PartCard, { props: { part: rows[0] } }).body;
	expect(html).toContain('2 queued');
	expect(html).toContain('1 running now');
});
