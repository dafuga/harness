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

test('Has work narrows the chosen category and shows real counts', () => {
	const [home] = parts('');
	const work = new Map([['HomePage', { queued: 2, running: 1 }]]);
	const rows = partsWithWork([{ ...home, id: 'TasksPage' }, home], work);
	expect(filterParts(rows, 'Pages', '', true)).toEqual([rows[0]]);
	const html = render(PartCard, { props: { part: rows[0] } }).body;
	expect(html).toContain('2 queued');
	expect(html).toContain('1 running now');
});
