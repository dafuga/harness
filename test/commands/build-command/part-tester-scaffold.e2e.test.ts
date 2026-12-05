import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { partTesterCheck } from '../../../src/commands/development-tooling/build-command/part-tester/partTesterCheck';
import { partTesterProject } from '../../../src/commands/development-tooling/build-command/part-tester/partTesterProject';
import type { PartReport } from '../../../src/commands/development-tooling/build-command/part-tester/partTester.types';
import { openPartRenderer } from '../../../src/commands/development-tooling/build-command/part-tester/renderPart';
import { atomicMarkup } from '../../../src/templates/development-tooling/atomicMarkup';
import {
	fixRealRows,
	fixtureCheckArgv,
	fixtureParts,
	partTesterWorkspace
} from './partTesterFixture';

const { part, props } = fixtureParts.valuePair;
const target = `packages/hub/src/components/${part[1]}`;
const library = '../../../../reports/src/components/shared-primitives/atoms';
let workspace: Awaited<ReturnType<typeof partTesterWorkspace>>;
let out: string;

/** The fixture part judged on its real rows, as a task whose part began as the atom scaffold. */
async function judged(stem: string) {
	const argv = [...fixtureCheckArgv(out, part, stem, props), '--scaffold', 'atomic'];
	const exit = await partTesterCheck(argv, workspace.root);
	const report = JSON.parse(readFileSync(join(out, `${stem}.json`), 'utf8')) as PartReport;
	return { exit, failures: report.failures };
}

beforeAll(async () => {
	workspace = await partTesterWorkspace();
	out = join(workspace.root, '.cache/out');
	fixRealRows(workspace.root);
});
afterAll(() => workspace?.remove());

describe('the shared tester on a part that began as the project scaffold', () => {
	test('refuses native markup that dropped the scaffold, and names what it saw', async () => {
		const { exit, failures } = await judged('native-pair');
		expect(exit).toBe(1);
		expect(failures.map((failure) => [failure.check, failure.seen])).toEqual([
			['scaffold', 'no @harness-tier line'],
			['scaffold', '5 native tags without the hx- prefix: <div>, <p>']
		]);
	});

	test('renders atom calls as real elements and passes the same rows', async () => {
		const file = join(workspace.root, target);
		const atomic = atomicMarkup(readFileSync(file, 'utf8'), target, 'molecule').replace(
			/<!-- @harness-atoms \S+ -->/,
			`<!-- @harness-atoms ${library} -->`
		);
		expect(atomic).toContain('<hx-p class="label-value-pair-value">{value}</hx-p>');
		writeFileSync(file, atomic);
		expect(await judged('atomic-pair')).toEqual({ exit: 0, failures: [] });
		// The tester's own renderer inlines the atoms, as the package's Svelte config says.
		const renderer = await openPartRenderer(workspace.root, partTesterProject(target));
		const { body } = (await renderer.part(target)).html(props);
		await renderer.close();
		expect(body).toMatch(/<p class="label-value-pair-value[^"]*">Sat 5 Dec, 10:00<\/p>/);
		expect(body).not.toContain('<hx-');
	});
});
