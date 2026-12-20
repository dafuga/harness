import { expect, test } from 'vitest';
import { render } from 'svelte/server';
import {
	explorerParts,
	filterParts,
	importSelection,
	mergeProjects
} from '../../src/lib/projects-sessions/hub-home/ProjectsFactory';
import PartCard from '../../src/components/projects-sessions/hub-home/PartCard.svelte';
import ProjectsPage from '../../src/components/projects-sessions/hub-home/ProjectsPage.svelte';
import { view } from './hub-personal-workspace.fixture';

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

test('mergeProjects deduplicates accented and plain names without dropping imported prototypes', () => {
	const revA = 'a'.repeat(64);
	const revB = 'b'.repeat(64);
	const revC = 'c'.repeat(64);
	const merged = mergeProjects(
		[
			{ id: 'base-nudge', name: 'Nudge' },
			{ id: 'base-elan', name: 'Élan' }
		],
		[
			{ project: 'nudge', name: 'nudge', revision: revA },
			{ project: 'elan', name: 'E\u0301lan', revision: revB },
			{ project: 'fluora', name: 'Fluora', revision: revC }
		]
	);
	expect(merged.map((p) => [p.id, p.name, p.isBase, p.imported?.project])).toEqual([
		['base-nudge', 'Nudge', true, 'nudge'],
		['base-elan', 'Élan', true, 'elan'],
		['import:fluora', 'Fluora', false, 'fluora']
	]);
	expect(importSelection('import:fluora', merged[2].imported!)).toEqual({
		projectId: 'import:fluora',
		branch: '',
		commit: revC,
		version: revC.slice(0, 8),
		part: 'Fluora'
	});
});

test('ProjectsPage renders without upload controls and accepts optional native prototypeRequest', () => {
	const html = render(ProjectsPage, {
		props: {
			view: {
				...view,
				projects: [{ id: 'p1', name: 'Élan' } as never],
				native: {
					projects: [{ id: 'p1', name: 'Élan' } as never],
					openProject: () => {},
					projectBusy: false,
					notices: [],
					prototypeRequest: async () => ({ projects: [] })
				}
			},
			overview: () => {}
		}
	}).body;
	expect(html).toContain('Élan');
	expect(html).not.toMatch(/type="file"|Upload/i);
});
