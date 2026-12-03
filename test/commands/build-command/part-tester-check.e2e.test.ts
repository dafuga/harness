import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { buildPartRows } from '../../../src/commands/development-tooling/build-command/buildPartRows';
import { partTesterCheck } from '../../../src/commands/development-tooling/build-command/part-tester/partTesterCheck';
import { partTesterHash } from '../../../src/commands/development-tooling/build-command/part-tester/partTesterHash';
import type { PartReport } from '../../../src/commands/development-tooling/build-command/part-tester/partTester.types';
import { partTesterWorkspace, realPlanFiles, realPlanFolder } from './partTesterFixture';

const rows = `${realPlanFolder}/part-rows.json`;
const target = 'packages/hub/src/components/shared-primitives/ShownItemRow.svelte';
let workspace: ReturnType<typeof partTesterWorkspace>;
let out: string;

const check = (...more: string[]) =>
	partTesterCheck(
		['--part', 'Item row', '--target', target, '--rows', rows, '--out', out, ...more],
		workspace.root
	);
const report = (stem: string) =>
	JSON.parse(readFileSync(join(out, `${stem}.json`), 'utf8')) as PartReport;

describe('the shared tester run as a part task check', () => {
	beforeAll(() => {
		workspace = partTesterWorkspace();
		out = join(workspace.root, '.cache/out');
		const { check: crops, elements, run } = realPlanFiles();
		const fixed = buildPartRows({ ...run, visual: crops.visual, elements: elements as never });
		writeFileSync(join(workspace.root, rows), JSON.stringify(fixed));
	});
	afterAll(() => workspace?.remove());

	test('rows or a tester that differ from the fixed hash judge nothing', async () => {
		const hash = await partTesterHash(workspace.root, rows);
		expect(await check('--stem', 'hashed', '--hash', hash)).toBe(0);
		writeFileSync(join(workspace.root, rows), JSON.stringify({ parts: [], page: [] }));
		expect(await check('--stem', 'weakened', '--hash', hash)).toBe(1);
		expect(existsSync(join(out, 'weakened.json'))).toBe(false);
	}, 120_000);

	test('a section is pictured at both sizes; the phone is looked at, not judged', async () => {
		const { check: crops, elements, run } = realPlanFiles();
		const fixed = buildPartRows({ ...run, visual: crops.visual, elements: elements as never });
		writeFileSync(join(workspace.root, rows), JSON.stringify(fixed));
		expect(await check('--stem', 'section', '--kind', 'section')).toBe(0);
		const seen = report('section');
		expect(seen).toMatchObject({ verdict: 'pass', rows: 5, failures: [] });
		expect(seen.screenshots.map((path) => path.split('/').at(-1))).toEqual([
			'section.example-1440x900.png',
			'section.example-390x844.png',
			'section.swap-1440x900.png'
		]);
		expect(seen.screenshots.every((path) => existsSync(path))).toBe(true);
		expect(seen.notes[0]).toContain('At 390x844 rows and order were not judged');
		expect(seen.advisory?.design).toEqual({ x: 253, y: 261, width: 738, height: 55 });
		expect(seen.advisory?.built?.width).toBeGreaterThan(0);
	}, 120_000);

	test('a part without example props cannot pass: its rows would be unproven', async () => {
		const bare = 'packages/hub/src/components/shared-primitives/NewBadge.svelte';
		const argv = ['--part', 'New badge', '--target', bare, '--rows', rows, '--out', out];
		expect(await partTesterCheck([...argv, '--stem', 'bare'], workspace.root)).toBe(1);
		expect(report('bare').failures[0].seen).toBe('no `example` export');
	}, 120_000);
});
