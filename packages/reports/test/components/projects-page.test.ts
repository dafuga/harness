import PageSpeed from '../../src/components/projects-sessions/hub-home/PageSpeed.svelte';
import type { PageMeasurements } from '../../src/lib/projects-sessions/hub-home/ProjectsFactory.types';
import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import PartCard from '../../src/components/projects-sessions/hub-home/PartCard.svelte';
import PartContract from '../../src/components/projects-sessions/hub-home/PartContract.svelte';
import ProjectsPage from '../../src/components/projects-sessions/hub-home/ProjectsPage.svelte';
import {
	explorerParts,
	filterParts,
	partsWithWork,
	projectPartWork
} from '../../src/lib/projects-sessions/hub-home/ProjectsFactory';
import { native, view } from './hub-personal-workspace.fixture';

function parts(
	desktop: string,
	contract?: Parameters<typeof explorerParts>[0]['factories'][number]['contract'],
	pageSpeed?: PageMeasurements
) {
	return explorerParts({
		project: 'Harness',
		source: 'live',
		counts: { pages: 1, components: 0, factories: 1, completeFactories: 1 },
		pages: [
			{
				name: 'HomePage',
				...{ pageSpeed },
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

const projectDirectory: NonNullable<typeof view.projectDirectory> = [
	{ name: 'Orion', state: 'needs-you', needsYou: 2 },
	{ name: 'Atlas', state: 'quiet', needsYou: 0 }
];
function page(data: Partial<typeof view>, catalog = false) {
	return render(ProjectsPage, {
		props: { view: { ...view, ...data }, readExplorer: catalog ? async () => parts('') : undefined }
	}).body;
}

test('search scopes results to the selected category, including factory summaries', () => {
	const rows = parts('');
	expect(filterParts(rows, 'Factories', '  PROGRESS ').map((r) => r.id)).toEqual(['PlansFactory']);
	expect(filterParts(rows, 'Pages', 'progress')).toEqual([]);
	expect(filterParts(rows, 'Pages', 'home page')[0].id).toBe('HomePage');
});

test('cards use ImageCard for non-factory parts and accept only local explorer screenshots', () => {
	const safe = '/api/explore/screenshot/home-page.png';
	const html = render(PartCard, { props: { part: parts(safe)[0] } }).body;
	expect(html.match(/data-part="PartCard"/g)).toHaveLength(1);
	expect(html).toContain(safe);
	expect(html).toContain('data-part="ImageCard"');
	expect(html).toContain('AppShell');
	for (const url of ['https://example.org/view.png', '/api/explore/screenshot/../private.png'])
		expect(parts(url)[0].image).toBeUndefined();
	const openHtml = render(PartCard, { props: { part: parts(safe)[0], onOpen: () => {} } }).body;
	expect(openHtml.match(/data-part="PartCard"/g)).toHaveLength(1);
	const factoryHtml = render(PartCard, {
		props: { part: { ...parts(safe)[1], image: safe } }
	}).body;
	expect(factoryHtml).not.toContain('data-part="ImageCard"');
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

test('part contract handles empty usedBy explicitly and wires openPart buttons', () => {
	expect(render(PartContract, { props: { usedBy: [] } }).body).toContain(
		'No page uses this part directly.'
	);
	const linked = render(PartContract, { props: { usedBy: ['HomePage'], openPart: () => {} } }).body;
	expect(linked).toContain('data-action="openPart"');
	expect(linked).toContain('HomePage');
	expect(render(PartContract, { props: {} }).body).not.toContain('Used by');
});

test('explorer parts preserve published reads and saves, including an empty list', () => {
	const contract = { inputs: [], outputs: [], states: [], errors: [], reads: ['plans'], saves: [] };
	const part = parts('', contract)[1];
	expect(part.contract?.reads).toEqual(['plans']);
	expect(part.contract?.saves).toEqual([]);
});

test('Projects renders summary above project chips and lists real Tracker choices', () => {
	const html = page({ projectDirectory }, true);
	expect(html.match(/data-part="ProjectsPage"/g)).toHaveLength(1);
	expect(html).toMatch(
		/class="proj-summary"[^>]*>Harness<\/.*aria-label="Choose a project".*aria-pressed="true"[^>]*>Harness<\/button>.*Orion.*Atlas/s
	);
	expect(html).not.toContain('Has work');
});

test('Projects keeps native IDs separate from a Tracker name even on collision without old Open project action', () => {
	const html = page({
		projectDirectory,
		native: { ...native!, projects: [{ id: 'Orion', name: 'Local', kind: 'local' }] }
	});
	expect(html).not.toContain('Open Local');
	expect(html).toContain('Local');
	expect(html).toContain('Orion');
	expect(html).not.toContain('2 need you');
});

test('Projects counts the selected shared snapshot with singular labels above chips', () => {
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
	expect(html).toMatch(/Shared: 1 page, 1 component, 1 factory.*Choose a project/s);
	expect(html).toMatch(/Pages.*Components.*Factories.*Overview/s);
});

test('Has work narrows the chosen category, ranks descending, and ignores zero or invalid counts', () => {
	const [home] = parts('');
	const workMap = projectPartWork([
		{
			name: 'harness',
			state: 'quiet',
			needsYou: 0,
			partWork: [
				{ id: 'HomePage', queued: 2, running: 1 },
				{ id: 'TasksPage', queued: 0, running: 0 },
				{ id: 'PlansPage', queued: Number.NaN, running: -3 }
			]
		}
	]);
	expect(workMap?.size).toBe(1);
	const rows = partsWithWork(
		[{ ...home, id: 'TasksPage' }, { ...home, id: 'PlansPage' }, home],
		workMap
	);
	expect(rows[0].id).toBe('HomePage');
	expect(filterParts(rows, 'Pages', '', true).map((r) => r.id)).toEqual(['HomePage']);
	const html = render(PartCard, { props: { part: rows[0] } }).body;
	expect(html).toContain('2 queued');
	expect(html).toContain('1 running now');
	const zeroHtml = render(PartCard, {
		props: { part: { ...home, work: { queued: 0, running: -1 } } }
	}).body;
	expect(zeroHtml).not.toContain('queued');
	expect(zeroHtml).not.toContain('running now');
});
function speed(measurements?: PageMeasurements) {
	const [page, factory] = parts('', undefined, measurements);
	expect(factory.pageSpeed).toBeUndefined();
	return render(PageSpeed, { props: { measurements: page.pageSpeed } })
		.body.replace(/<!--.*?-->/g, '')
		.replace(/\s+/g, ' ');
}

test('missing or invalid measurements never imply a healthy page or unchanged release', () => {
	for (const html of [
		speed(),
		speed({ sizeKB: -1, loadSeconds: { Mac: Infinity, Web: -1 }, changeSeconds: NaN })
	]) {
		expect(html).toContain('Page size unavailable');
		expect(html.match(/Unavailable/g)).toHaveLength(3);
		expect(html).toContain('Comparison with the last release unavailable');
		expect(html).not.toMatch(/Good|Too big|NaN|Infinity| KB|Same as/);
	}
});

test('page readings keep device order, zeroes, budget boundaries and signed release differences', () => {
	const html = speed({
		sizeKB: 400,
		budgetKB: 350,
		loadSeconds: { Mac: 0, Web: 1.2, iPhone: 3.6 },
		changeSeconds: -0.4
	});
	expect(html).toContain('400 KB of 350 KB allowed');
	expect(html).toContain('Too big');
	expect(html).toMatch(/Mac.*0\.0 s.*Web.*1\.2 s.*iPhone.*3\.6 s/);
	expect(html).toContain('0.4 s faster');
	expect(speed({ sizeKB: 350, budgetKB: 350, changeSeconds: 0 })).toMatch(
		/Good.*Same as the last release/
	);
	const partial = speed({ sizeKB: 450, loadSeconds: { Web: 0.9 }, changeSeconds: 0.3 });
	expect(partial).toMatch(/Mac.*Unavailable.*Web.*0\.9 s.*iPhone.*Unavailable.*0\.3 s slower/);
	expect(partial).not.toMatch(/Too big|Good|allowed/);
});
