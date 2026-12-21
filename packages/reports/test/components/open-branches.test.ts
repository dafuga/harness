import { expect, test } from 'vitest';
import { render } from 'svelte/server';
import OpenBranches from '../../src/components/projects-sessions/hub-home/OpenBranches.svelte';
import type { OpenBranch } from '../../src/components/projects-sessions/hub-home/OpenBranch.types';

const branches: OpenBranch[] = [
	{ branch: 'hub/parts-history', partsChanged: 9, lastTestedSha: '6ed8e66', testingNow: true },
	{
		branch: 'hub/prototype-page',
		partsChanged: 1,
		lastTestedSha: 'b4846b2',
		notTested: 1,
		commitsBehind: 1
	},
	{
		branch: 'hub/task-card-computer',
		partsChanged: 2,
		lastTestedSha: 'fcdcdcb',
		notTested: 2,
		commitsBehind: 2
	},
	{ branch: 'hub/prototype-canvas', partsChanged: 1, lastTestedSha: '540c73c' },
	{ branch: 'hub/extra', partsChanged: 3, lastTestedSha: 'aaaaaaa', notTested: 1 }
];

test('open branches list the prototype rows and collapse past four', () => {
	const html = render(OpenBranches, { props: { branches, onOpen: () => {} } }).body;
	expect(html).toContain('Open branches');
	expect(html).toContain('5 open · 3 with parts not tested on the head');
	expect(html).toContain('9 parts changed · last tested 6ed8e66');
	expect(html).toContain('Testing now');
	expect(html).toContain('1 part not tested on the head, 1 commit behind');
	expect(html).toContain('2 parts not tested on the head, 2 commits behind');
	expect(html).toContain('Tested on the head');
	expect(html).toContain('Show all 5');
	expect(html).not.toContain('hub/extra');
	expect(html.match(/data-part="OpenBranches"/g)).toHaveLength(1);
});

test('open branches render nothing when there are none', () => {
	expect(render(OpenBranches, { props: { branches: [] } }).body).not.toContain('Open branches');
});
