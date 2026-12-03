import { readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { partTesterCheck } from '../../../src/commands/development-tooling/build-command/part-tester/partTesterCheck';
import type { PartReport } from '../../../src/commands/development-tooling/build-command/part-tester/partTester.types';
import { planProofShell, proofSidebar, sidebarProps } from './partLayoutFixture';
import { fixtureCheckArgv, partTesterWorkspace } from './partTesterFixture';

let workspace: Awaited<ReturnType<typeof partTesterWorkspace>>;
let out: string;

/** A fixture part judged on its fixed rows; `more` are further check arguments. */
async function judged(part: string[], stem: string, props: object, more: string[] = []) {
	const argv = [...fixtureCheckArgv(out, part, stem, props), ...more];
	const exit = await partTesterCheck(argv, workspace.root);
	const report = JSON.parse(readFileSync(join(out, `${stem}.json`), 'utf8')) as PartReport;
	return {
		exit,
		report,
		failures: report.failures,
		shots: report.screenshots.map((s) => basename(s))
	};
}

beforeAll(async () => {
	workspace = await partTesterWorkspace();
	out = join(workspace.root, '.cache/out');
	await planProofShell(workspace.root);
});
afterAll(() => workspace?.remove());

describe('a shared layout part in the tester', () => {
	test('a sidebar whose crop spans the height is given that height, and judged as a component', async () => {
		// A sidebar takes its height from the app's shell: alone it is only as tall as its links.
		const side = await judged(proofSidebar, 'proof-sidebar', sidebarProps);
		expect(side).toMatchObject({ exit: 0, failures: [] });
		expect(side.shots).toEqual([
			'proof-sidebar.example-800x600.png',
			'proof-sidebar.swap-800x600.png',
			'proof-sidebar.built-204x600.png'
		]);
		expect(side.report.picture).toMatchObject({
			design: { width: 200, height: 600, background: [250, 252, 254] },
			seen: { width: 200, height: 600, background: [250, 252, 254] }
		});
	}, 180_000);

	test('the same sidebar judged as a plain component is only as tall as its content', async () => {
		const [name, file] = proofSidebar;
		const plain = await judged([name, file, 'component'], 'proof-sidebar', sidebarProps);
		expect(plain.exit).toBe(1);
		expect(plain.failures[0]).toMatchObject({
			check: 'picture',
			expected:
				'the part 200x600 px, the size the design crop draws it (each side within 2px or 4%)',
			seen: '200x108 px'
		});
	}, 180_000);
});
