import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { partTesterCheck } from '../../../src/commands/development-tooling/build-command/part-tester/partTesterCheck';
import type { PartReport } from '../../../src/commands/development-tooling/build-command/part-tester/partTester.types';
import {
	planProofShell,
	proofPlainTabBar,
	proofShell,
	proofSidebar,
	shellProps
} from './partLayoutFixture';
import { fixtureCheckArgv, partTesterWorkspace } from './partTesterFixture';

let workspace: Awaited<ReturnType<typeof partTesterWorkspace>>;
let out: string;
const sidebar = `packages/hub/src/components/${proofSidebar[1]}`;
const tabBar = `packages/hub/src/components/${proofPlainTabBar[1]}`;
/** What the build's check of a part that uses the sidebar names: the child, and that it is a layout part. */
const uses = ['--uses', sidebar, '--layouts', JSON.stringify([[proofSidebar[0], sidebar]])];

/** The fixture page judged as a part that must use the shared sidebar. */
async function judged(file: string, stem: string, wrong = '', extra = uses) {
	const part = [proofShell[0], file, proofShell[2]];
	const argv = [...fixtureCheckArgv(out, part, stem, { ...shellProps, wrong }), ...extra];
	const exit = await partTesterCheck(argv, workspace.root);
	const report = JSON.parse(readFileSync(join(out, `${stem}.json`), 'utf8')) as PartReport;
	return { exit, failures: report.failures };
}
const compose = { row: sidebar, check: 'compose' };

beforeAll(async () => {
	workspace = await partTesterWorkspace();
	out = join(workspace.root, '.cache/out');
	await planProofShell(workspace.root);
});
afterAll(() => workspace?.remove());

describe('a page that must use a shared layout part', () => {
	test('a page that imports and renders the shared sidebar, and draws no other, passes', async () => {
		expect(await judged(proofShell[1], 'shell-shared')).toEqual({ exit: 0, failures: [] });
	}, 180_000);

	test('a page that draws the sidebar itself fails: by its source and by what it renders', async () => {
		// The same rows are on the page either way: the source and the elements tell them apart.
		const redrawn = await judged(
			'planning-collaboration/ProofShellRedrawn.svelte',
			'shell-redrawn'
		);
		expect(redrawn.exit).toBe(1);
		expect(redrawn.failures).toEqual([
			{
				...{ ...compose, viewport: '800x600' },
				expected:
					'the shared layout component ProofSidebar.svelte draws Proof sidebar, once: every page uses the same one and none draws a copy of it',
				seen: expect.stringMatching(
					/^6 of 6 rows of Proof sidebar are drawn outside the shared component: "Home" in <a\.own-link> at 16,16, link "Home" in <a\.own-link> at 16,16, "Tasks" in <a\.own-link> at 16,44, and 3 more$/
				)
			},
			{
				...{ ...compose, viewport: 'source' },
				expected:
					'the shared layout component ProofSidebar.svelte is imported and rendered: every page uses the same one and none draws its own',
				seen: 'no import of it: drawn again inline or left out'
			}
		]);
	}, 180_000);

	test('a page that uses the shared sidebar and draws a copy of it beside it fails too', async () => {
		const copied = await judged(proofShell[1], 'shell-copied', 'copy');
		expect(copied.exit).toBe(1);
		const [copy] = copied.failures.filter((failure) => failure.check === 'compose');
		expect(copy).toMatchObject({ ...compose, viewport: '800x600' });
		expect(copy.seen).toMatch(
			/^6 of 6 rows of Proof sidebar are drawn outside the shared component: "Home" in <a\.own-link> at \d+,\d+/
		);
	}, 180_000);
});

describe('viewport-scoped shared layout composition', () => {
	test('desktop does not flag PhoneTabBar for Sidebar labels, and checks PhoneTabBar at phone width', async () => {
		const file = 'planning-collaboration/ProofShellWithTabBar.svelte';
		const source = readFileSync(join(workspace.root, 'packages/hub/src/components', proofShell[1]), 'utf8')
			.replace(
				"import ProofSidebar from '../shared-primitives/ProofSidebar.svelte';",
				"import ProofSidebar from '../shared-primitives/ProofSidebar.svelte';\n\timport ProofTabBar from '../shared-primitives/ProofTabBar.svelte';"
			)
			.replace(
				'</main>',
				'</main>\n\t<div class="phone-tabs"><ProofTabBar tabs={links.slice(0, 2)} /></div>'
			)
			.replace(
				'</style>',
				'.phone-tabs { display: none; }\n@media (max-width: 500px) { .phone-tabs { display: flex; } }\n</style>'
			);
		writeFileSync(join(workspace.root, 'packages/hub/src/components', file), source);
		const both = [
			'--uses',
			`${sidebar},${tabBar}`,
			'--layouts',
			JSON.stringify([
				[proofSidebar[0], sidebar],
				[proofPlainTabBar[0], tabBar]
			])
		];
		const seen = await judged(file, 'shell-sidebar-and-tabbar', '', both);
		expect(seen.failures.filter((f) => f.check === 'compose')).toEqual([]);
	}, 180_000);
});
