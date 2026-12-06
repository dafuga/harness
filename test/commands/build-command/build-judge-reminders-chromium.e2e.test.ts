import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { pageLooks } from '../../../src/commands/development-tooling/build-command/designLook';
import { inspectPlanBoard } from '../../../src/commands/development-tooling/build-command/designPlanArtboard';
import { buildPartRows } from '../../../src/commands/development-tooling/build-command/buildPartRows';
import { withLooks } from '../../../src/commands/development-tooling/build-command/buildPartLooks';
import { partTesterCheck } from '../../../src/commands/development-tooling/build-command/part-tester/partTesterCheck';
import type { PartReport } from '../../../src/commands/development-tooling/build-command/part-tester/partTester.types';
import { withTempDir } from '../../support/temporary';
import { remindersPlanFiles } from './hubRemindersFixture';

const repo = process.cwd();
const remindersDir = join(repo, 'test/commands/build-command/fixtures/hub-reminders-page/run-HrIDzp');

describe('Reminders rebuild run-HrIDzp in Chromium (nxr4bv)', () => {
	test(
		'PageTitleHeading (wrong truncated text + 184px width) and Sidebar (5 mismatched nav icons at 1:1) both FAIL in Chromium',
		() =>
			withTempDir('nxr4bv-chromium-', async (temp) => {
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
				const base = buildPartRows(input);
				const fixed = withLooks(
					{
						...base,
						pageName: 'HubRemindersPage',
						viewport: { width: 1440, height: 960 },
						read: {
							blob: 'run-HrIDzp',
							viewport: { width: 1440, height: 960 },
							elements: elements.length,
							scheme: 1
						}
					},
					input,
					looks
				);
				const rowsFile = join(temp, 'part-rows.json');
				const out = join(temp, 'out');
				writeFileSync(rowsFile, JSON.stringify(fixed));

				const headingExit = await partTesterCheck(
					[
						'--part',
						'PageTitleHeading',
						'--kind',
						'component',
						'--target',
						'packages/hub/src/components/shared-primitives/PageTitleHeading.svelte',
						'--rows',
						rowsFile,
						'--out',
						out,
						'--stem',
						'shared-0',
						'--reused',
						JSON.stringify(['HubRemindersPage'])
					],
					repo
				);
				const headingReport = JSON.parse(readFileSync(join(out, 'shared-0.json'), 'utf8')) as PartReport;
				expect(headingExit).toBe(1);
				expect(headingReport.verdict).toBe('fail');
				expect(headingReport.failures.some((f) => f.row === 'e38' && f.check === 'example')).toBe(true);
				expect(
					headingReport.failures.some((f) => /width|truncat|overflow|184/i.test(`${f.expected} ${f.seen}`))
				).toBe(true);

				const sidebarExit = await partTesterCheck(
					[
						'--part',
						'Sidebar',
						'--kind',
						'layout',
						'--target',
						'packages/hub/src/components/shared-primitives/Sidebar.svelte',
						'--rows',
						rowsFile,
						'--out',
						out,
						'--stem',
						'layout-0',
						'--reused',
						JSON.stringify(['HubRemindersPage'])
					],
					repo
				);
				const sidebarReport = JSON.parse(readFileSync(join(out, 'layout-0.json'), 'utf8')) as PartReport;
				expect(sidebarExit).toBe(1);
				expect(sidebarReport.verdict).toBe('fail');
				const iconFails = sidebarReport.failures.filter((f) => f.check === 'look');
				expect(iconFails.length).toBeGreaterThanOrEqual(5);
			}),
		180_000
	);
});
