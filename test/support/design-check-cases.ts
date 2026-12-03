import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect } from 'vitest';
import { missingTexts } from '../../src/commands/development-tooling/build-command/designContentInventory';
import { runHarness } from './cli';
import { designCallCases } from './design-call-cases';
import { referenceProviders, seedReferences } from './design-reference-fixture';
import { seedOldScreen, tried } from './design-reference-run';
import type { TemporaryRepo } from './temporary.types';

/**
 * `harness design page <name>` in the look of style pictures. Its receipt is read whether the run
 * ends in a drawing or blocked, so a drawing refused at every rung shows its reasons.
 */
async function drawStyledPage(root: string, name: string) {
	const style = await seedReferences(root, ['StyleDesktop.png', 'StylePhone.png']);
	const args = ['design', 'page', name, '--budget-usd', '1', '--json'];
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
	const result = await drawStyledPage(root, 'UsageChartPage');
	const boxes =
		'phone haiku: 3 empty boxes stand where icons belong: draw each icon as an inline SVG shape.';
	expect(refused(result)).toEqual([boxes, boxes]);
	expect(tried(result)).toEqual([
		'content haiku passed',
		'desktop sonnet passed',
		'phone haiku check failed, check failed',
		'phone sonnet passed'
	]);
	expect(result).toMatchObject({ status: 'review', canvas: 'usage-chart-page' });
	const desktop = await readFile(join(root, 'designs/usage-chart-page/Desktop.html'), 'utf8');
	expect(desktop).toContain('class="bar" style="height:24px"');
}

/**
 * A name and its value that the inventory joined with a dash are shown when each is, apart. The
 * reader of the old screen is told to list them apart, and to describe only in notes.
 */
async function joinedTexts({ root }: TemporaryRepo) {
	const result = await drawStyledPage(root, 'UsageSharesPage');
	const lacked =
		'phone haiku: the drawing lacks 1 of 10 content items: "Harness builder — 31% of this week": show each with its exact text.';
	expect.soft(refused(result)).toEqual([lacked, lacked]);
	const read = JSON.parse(await readFile(join(root, result.run, 'step-content-1.json'), 'utf8'));
	expect.soft(read.inputs.prompt).toContain('Never join two texts in one item');
	expect.soft(read.inputs.prompt).toContain('how full a bar is) goes only in the note');
	expect(tried(result)).toEqual([
		'content haiku passed',
		'desktop sonnet passed',
		'phone haiku check failed, check failed',
		'phone sonnet passed'
	]);
	expect(result.scores.desktop).toMatchObject({ contentShown: 10, contentItems: 10 });
}

/** Only a spaced dash is a join, and each part of it must be shown: nothing else is split. */
function dashJoins() {
	const shown = 'Harness builder\n31% of this week\nSun\nMon';
	expect(missingTexts(shown, ['Harness builder — 31% of this week', 'Mon – Sun'])).toEqual([]);
	const whole = [
		'Harness builder — 9% of this week',
		'Sun, Mon',
		'Sun - Mon',
		'Sun—Mon',
		'Sun / Mon'
	];
	expect(missingTexts(shown, whole)).toEqual(whole);
}

/**
 * Every case of `harness design page` that is a title and its run in a fresh repo: what a model
 * call goes through on a busy host, then what the checks of a drawn artboard let through.
 */
export const designPageCases = [
	...designCallCases,
	['keeps the near-square bars of a chart and still refuses empty icon boxes', chartBars],
	['takes a name and its value joined by a dash as shown when each is, apart', joinedTexts],
	['takes apart only a text joined by a spaced dash, and needs each part shown', dashJoins]
] as const;
