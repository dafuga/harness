import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { buildPartRows } from '../../../src/commands/development-tooling/build-command/buildPartRows';
import { withLooks } from '../../../src/commands/development-tooling/build-command/buildPartLooks';
import { pageLooks } from '../../../src/commands/development-tooling/build-command/designLook';
import { inspectPlanBoard } from '../../../src/commands/development-tooling/build-command/designPlanArtboard';
import { measureScheme } from '../../../src/commands/development-tooling/build-command/designRender';
import { partTesterCheck } from '../../../src/commands/development-tooling/build-command/part-tester/partTesterCheck';
import type { PartReport } from '../../../src/commands/development-tooling/build-command/part-tester/partTester.types';
import { withTempDir } from '../../support/temporary';
import { remindersPlanFiles } from './hubRemindersFixture';

const repo = process.cwd();
const remindersDir = join(
	repo,
	'test/commands/build-command/fixtures/hub-reminders-page/run-HrIDzp'
);

async function writeRemindersRows(temp: string) {
	const { check, elements, plan } = remindersPlanFiles();
	const artboard0 = readFileSync(join(remindersDir, 'artboard-0.html'), 'utf8');
	const { looks } = await inspectPlanBoard(repo, artboard0, async (page) => {
		await page.setViewportSize({ width: 1440, height: 960 });
		return pageLooks(page);
	});
	const input = {
		main: plan.main,
		shared: [...(plan.layout ?? []), ...plan.shared],
		data: plan.data,
		visual: check.visual,
		elements
	};
	const fixed = withLooks(
		{
			...buildPartRows(input),
			pageName: 'HubRemindersPage',
			viewport: { width: 1440, height: 960 },
			read: {
				blob: 'run-HrIDzp',
				viewport: { width: 1440, height: 960 },
				elements: elements.length,
				scheme: measureScheme
			}
		},
		input,
		looks
	);
	const rowsFile = join(temp, 'part-rows.json');
	writeFileSync(rowsFile, JSON.stringify(fixed));
	return rowsFile;
}

async function runJudge(
	rowsFile: string,
	out: string,
	spec: { part: string; kind: string; target: string; stem: string }
) {
	const exit = await partTesterCheck(
		[
			...['--part', spec.part, '--kind', spec.kind, '--target', spec.target],
			...['--rows', rowsFile, '--out', out, '--stem', spec.stem],
			...['--reused', JSON.stringify(['HubRemindersPage'])]
		],
		repo
	);
	const report = JSON.parse(readFileSync(join(out, `${spec.stem}.json`), 'utf8')) as PartReport;
	return { exit, report };
}

async function assertRemindersFailures(temp: string) {
	const rowsFile = await writeRemindersRows(temp);
	const out = join(temp, 'out');
	const heading = await runJudge(rowsFile, out, {
		part: 'PageTitleHeading',
		kind: 'component',
		target: 'packages/hub/src/components/shared-primitives/PageTitleHeading.svelte',
		stem: 'shared-0'
	});
	expect(heading.exit).toBe(1);
	expect(heading.report.verdict).toBe('fail');
	expect(heading.report.failures.some((f) => f.row === 'e38' && f.check === 'example')).toBe(true);
	expect(
		heading.report.failures.some((f) =>
			/width|truncat|overflow|184/i.test(`${f.expected} ${f.seen}`)
		)
	).toBe(true);

	const sidebar = await runJudge(rowsFile, out, {
		part: 'Sidebar',
		kind: 'layout',
		target: 'packages/hub/src/components/shared-primitives/Sidebar.svelte',
		stem: 'layout-0'
	});
	expect(sidebar.exit).toBe(1);
	expect(sidebar.report.verdict).toBe('fail');
	expect(sidebar.report.failures.filter((f) => f.check === 'look').length).toBeGreaterThanOrEqual(
		5
	);
}

describe('Reminders rebuild run-HrIDzp in Chromium (nxr4bv)', () => {
	test(
		'PageTitleHeading (wrong truncated text + 184px width) and Sidebar (5 mismatched nav icons at 1:1) both FAIL in Chromium',
		() => withTempDir('nxr4bv-chromium-', assertRemindersFailures),
		180_000
	);
});
