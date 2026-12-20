import { expect, test } from 'vitest';
import { render } from 'svelte/server';
import {
	explorerParts,
	filterParts
} from '../../src/lib/projects-sessions/hub-home/ProjectsFactory';
import PageSpeed from '../../src/components/projects-sessions/hub-home/PageSpeed.svelte';
import type { PageMeasurements } from '../../src/lib/projects-sessions/hub-home/ProjectsFactory';
import PartCard from '../../src/components/projects-sessions/hub-home/PartCard.svelte';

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

test('only page detail cards render speed, including when the live feed omits readings', () => {
	const [page, factory] = parts('');
	const card = (part: typeof page) =>
		render(PartCard, { props: { part } }).body.replace(/<!--.*?-->/g, '');
	expect(card(page)).toContain('Page size unavailable');
	expect(card(page)).not.toContain('No additional details published');
	expect(card(parts('', undefined, { sizeKB: 128 })[0])).toContain('128 KB');
	expect(card(factory)).not.toContain('Size and speed');
	expect(card({ ...page, category: 'Components' })).not.toContain('Size and speed');
});
