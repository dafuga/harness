import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { readThemeTokens } from '../../../src/commands/development-tooling/build-command/buildThemeTokens';
import { partTesterCheck } from '../../../src/commands/development-tooling/build-command/part-tester/partTesterCheck';
import type { PartReport } from '../../../src/commands/development-tooling/build-command/part-tester/partTester.types';
import {
	badgeTokens,
	desktopPackage,
	fixThemedRows,
	themedPart,
	themedTarget,
	writeThemedBadge
} from './partProjectFixture';
import { partTesterWorkspace, realPlanFolder } from './partTesterFixture';

const rows = `${realPlanFolder}/part-rows.json`;
const projects = ['hub', 'desktop'];
let workspace: Awaited<ReturnType<typeof partTesterWorkspace>>;
let out: string;

/** The themed badge of one package judged on the fixed rows, with its own example props. */
async function judged(project: string) {
	const target = themedTarget(project);
	const argv = ['--part', themedPart, '--kind', 'component', '--target', target, '--rows', rows];
	const exit = await partTesterCheck([...argv, '--out', out, '--stem', project], workspace.root);
	const report = JSON.parse(readFileSync(join(out, `${project}.json`), 'utf8')) as PartReport;
	return { exit, failures: report.failures.map(({ check, seen }) => [check, seen]) };
}

beforeAll(async () => {
	workspace = await partTesterWorkspace();
	out = join(workspace.root, '.cache/out');
	desktopPackage(workspace.root);
	for (const project of projects) writeThemedBadge(workspace.root, project);
});
afterAll(() => workspace?.remove());

describe('the project a part is judged in', () => {
	test("each app's theme is read from the style sheets its own root layout loads", async () => {
		// Desktop and the Hub share one palette: the Hub's layout loads the Desktop's two sheets.
		const hub = await readThemeTokens(workspace.root, 'packages/hub/');
		const desktop = await readThemeTokens(workspace.root, 'packages/desktop/');
		expect(Object.keys(hub ?? {})).toEqual(expect.arrayContaining(Object.values(badgeTokens)));
		expect(desktop).toEqual(hub);
	}, 180_000);

	test("a part written in theme tokens passes in the Desktop app's styles as in the Hub's", async () => {
		// Batch 14: Desktop parts were rendered with no app style sheet, in serif text with black
		// ink and lines, so all 15 failed whatever their code. One part and the same rows here.
		const theme = await readThemeTokens(workspace.root, 'packages/hub/');
		fixThemedRows(workspace.root, theme ?? {});
		expect(await judged('hub')).toEqual({ exit: 0, failures: [] });
		expect(await judged('desktop')).toEqual({ exit: 0, failures: [] });
	}, 300_000);
});
