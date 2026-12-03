import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect } from 'vitest';
import { runHarness } from './cli';
import { designCallCases } from './design-call-cases';
import { referenceProviders, seedReferences } from './design-reference-fixture';
import { seedOldScreen, tried } from './design-reference-run';
import type { TemporaryRepo } from './temporary.types';

/**
 * `harness design page UsageChartPage` in the look of style pictures. Its receipt is read whether
 * the run ends in a drawing or blocked, so a drawing refused at every rung shows its reasons.
 */
async function drawChartPage(root: string) {
	const style = await seedReferences(root, ['StyleDesktop.png', 'StylePhone.png']);
	const args = ['design', 'page', 'UsageChartPage', '--budget-usd', '1', '--json'];
	for (const picture of style) args.push('--style', picture);
	args.push(...(await seedOldScreen(root)));
	const run = await runHarness(args, root, false, await referenceProviders(root));
	return JSON.parse(run.stdout);
}

/** Each drawing a check refused, as "stage model: reason". */
const refused = (result: { attempts: { stage: string; model: string; reason?: string }[] }) =>
	result.attempts.flatMap(({ stage, model, reason }) =>
		reason ? [stage + ' ' + model.split('-')[1] + ': ' + reason] : []
	);

/** The bars of a chart are its data: only the equal empty boxes beside them stand for icons. */
async function chartBars({ root }: TemporaryRepo) {
	const result = await drawChartPage(root);
	expect(refused(result)).toEqual([
		'phone haiku: 3 empty boxes stand where icons belong: draw each icon as an inline SVG shape.'
	]);
	expect(tried(result)).toEqual([
		'content haiku passed',
		'desktop sonnet passed',
		'phone haiku check failed',
		'phone sonnet passed'
	]);
	expect(result).toMatchObject({ status: 'review', canvas: 'usage-chart-page' });
	const desktop = await readFile(join(root, 'designs/usage-chart-page/Desktop.html'), 'utf8');
	expect(desktop).toContain('class="bar" style="height:24px"');
}

/**
 * Every case of `harness design page` that is a title and its run in a fresh repo: what a model
 * call goes through on a busy host, then what the checks of a drawn artboard let through.
 */
export const designPageCases = [
	...designCallCases,
	['keeps the near-square bars of a chart and still refuses empty icon boxes', chartBars]
] as const;
