import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { fixBuildJudge } from '../../../src/commands/development-tooling/build-command/buildJudge';
import type { BuildRows } from '../../../src/commands/development-tooling/build-command/buildPartRows.types';
import { partTesterHash } from '../../../src/commands/development-tooling/build-command/part-tester/partTesterHash';
import {
	itemRowPlan,
	partTesterWorkspace,
	realPlanFiles,
	realPlanFolder
} from './partTesterFixture';

let workspace: ReturnType<typeof partTesterWorkspace>;
const rows = `${realPlanFolder}/part-rows.json`;
const env = () => ({ PATH: process.env.PATH, HOME: process.env.HOME, TMPDIR: process.env.TMPDIR });
const libs = process.env.LD_LIBRARY_PATH;

describe('fixing the judge of a build', () => {
	afterEach(() => workspace?.remove());

	test('rows are written by script, committed, hashed with the tester, and Chromium is started once', async () => {
		workspace = partTesterWorkspace();
		const { root } = workspace;
		const judge = await fixBuildJudge(root, itemRowPlan(), { ...env(), LD_LIBRARY_PATH: libs });
		expect(judge).toEqual({
			rows,
			hash: await partTesterHash(root, rows),
			out: join(root, '.cache/harness/part-tester/HubListDetailPage/run-fixture'),
			...(libs ? { libs } : {})
		});
		const fixed = JSON.parse(readFileSync(join(root, rows), 'utf8')) as BuildRows;
		expect(fixed.parts.find((part) => part.part === 'Item row')?.rows).toHaveLength(5);
		const log = execFileSync('git', ['log', '-1', '--format=%s', '--', rows], { cwd: root });
		expect(String(log).trim()).toBe('chore: fix the part rows of HubListDetailPage');
		expect(existsSync(judge!.out)).toBe(true);
	}, 120_000);

	test('a "used by" the design does not bear out is fixed with the rows as not required', async () => {
		workspace = partTesterWorkspace();
		const { run } = realPlanFiles();
		const main = run.main.map((part) => ({ ...part, image: null }));
		const plan = { ...itemRowPlan(), main, shared: run.shared };
		await fixBuildJudge(workspace.root, plan, { ...env(), LD_LIBRARY_PATH: libs });
		const fixed = JSON.parse(readFileSync(join(workspace.root, rows), 'utf8')) as BuildRows;
		const unshown = fixed.parts.flatMap((part) =>
			'unshown' in part ? [[part.part, part.unshown]] : []
		);
		// The plan names To do list for Text action button; every link of that kind is drawn elsewhere.
		expect(unshown).toEqual([['To do list', ['Text action button']]]);
	}, 120_000);

	test('a plan without a design tree, or a project without the tester, gets no judge', async () => {
		workspace = partTesterWorkspace();
		const { root } = workspace;
		unlinkSync(join(root, realPlanFolder, 'elements.json'));
		expect(await fixBuildJudge(root, itemRowPlan(), env())).toBeUndefined();
		workspace.remove();
		workspace = partTesterWorkspace();
		rmSync(join(workspace.root, 'src'));
		expect(await fixBuildJudge(workspace.root, itemRowPlan(), env())).toBeUndefined();
		expect(existsSync(join(workspace.root, rows))).toBe(false);
	});

	test('a computer that cannot start Chromium stops the build before any paid turn', async () => {
		workspace = partTesterWorkspace();
		const broken = { ...env(), HOME: join(workspace.root, 'no-browsers-here') };
		await expect(fixBuildJudge(workspace.root, itemRowPlan(), broken)).rejects.toThrow(
			'The shared part tester cannot run on this computer.'
		);
	}, 120_000);
});
