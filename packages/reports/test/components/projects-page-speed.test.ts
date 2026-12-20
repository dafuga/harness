import PageSpeed from '../../src/components/projects-sessions/hub-home/PageSpeed.svelte';
import type { PageMeasurements } from '../../src/lib/projects-sessions/hub-home/ProjectsFactory.types';
import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import { explorerParts } from '../../src/lib/projects-sessions/hub-home/ProjectsFactory';

function speed(pageSpeed?: PageMeasurements) {
	const [page, factory] = explorerParts({
		project: 'Harness',
		source: 'live',
		counts: { pages: 1, components: 0, factories: 1, completeFactories: 1 },
		pages: [
			{
				name: 'HubHomePage',
				kind: 'page',
				group: 'pages',
				path: 'Home.svelte',
				status: 'Live',
				usedBy: [],
				pageSpeed
			}
		],
		components: [],
		factories: [
			{
				name: 'DemoFactory',
				summary: '',
				group: 'hub-operations',
				status: 'Complete',
				stepCount: 1,
				usedBy: []
			}
		]
	});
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
