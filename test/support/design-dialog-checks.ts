import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect } from 'vitest';
import { seedReferences } from './design-reference-fixture';
import {
	designPage,
	reasons,
	refusals,
	seedOldScreen,
	seedSavedDesign,
	tokenStyles,
	tried
} from './design-reference-run';
import { withTempRepo } from './temporary';
import type { TemporaryRepo } from './temporary.types';

/** The prompt one model call of a run was sent. */
const asked = async (
	root: string,
	result: { run: string; canvas: string },
	step: string
): Promise<string> =>
	JSON.parse(await readFile(join(root, result.run, step), 'utf8')).inputs.prompt;

const board = (root: string, result: { run: string; canvas: string }, file: string) =>
	readFile(join(root, 'designs', result.canvas, file), 'utf8');

/**
 * The page behind has an approved design saved: the command lays that design under a scrim and
 * the model draws the dialog alone. A drawing that covers the page climbs a rung.
 */
async function overSavedPage(repo: TemporaryRepo) {
	const { root } = repo;
	const [savedDesktop] = await seedSavedDesign(repo);
	const content = await seedOldScreen(root);
	const { result } = await designPage(root, 'TasksQuotaDialog', content);
	expect(tried(result)).toEqual([
		'content haiku passed',
		'desktop sonnet check failed, check failed',
		'desktop opus passed',
		'phone haiku passed'
	]);
	expect(reasons(result)[1]).toContain('page behind the dialog shows through only 0%');
	expect(result.behind).toMatchObject({ page: 'HubTasksPage', saved: savedDesktop });
	expect(result.behind.shown.desktop).toBeGreaterThan(0.5);
	// The scrim over the approved page does not count against the look.
	expect(result.scores.desktop.style).toBeGreaterThan(0.9);
	// The reader of the old screen is offered the saved pages; the drawing model is not asked
	// for the page.
	expect(await asked(root, result, 'step-content-1.json')).toContain('HubTasksPage');
	expect(await asked(root, result, 'step-desktop-1.json')).toContain('Draw only the dialog');
	const desktop = await board(root, result, 'Desktop.html');
	expect(desktop).toContain('content="1440x960"');
	expect(desktop).toMatch(
		/<div data-behind[^>]*>[\s\S]*Tasks[\s\S]*<div data-scrim[\s\S]*Raise limit/
	);
	// The shared token block is the saved design's on both layouts; the page laid behind adds
	// nothing to it.
	const [wide, narrow] = await tokenStyles(root, result.canvas);
	expect(wide).toContain('--primary:#f3c33b}');
	expect(narrow).toBe(wide);
	// On the phone the dialog is a sheet that fills the artboard: no page is laid behind it.
	expect(await asked(root, result, 'step-phone-1.json')).toContain('sheet that fills the artboard');
	expect(await board(root, result, 'Phone.html')).not.toContain('data-behind');
	// --over names the page when the old screen does not show it.
	const forced = await designPage(root, 'ForcedQuotaDialog', [
		...content,
		...['--over', 'HubTasksPage', '--model', 'opus']
	]);
	expect(tried(forced.result)).toEqual([
		'content opus passed',
		'desktop opus passed',
		'phone opus passed'
	]);
	expect(forced.result.behind).toMatchObject({ page: 'HubTasksPage', saved: savedDesktop });
	expect(await board(root, forced.result, 'Desktop.html')).toContain('<div data-behind');
}

/**
 * No design of the page behind is saved: the model draws that page from what the old screen
 * showed of it. A page drawn empty, or a phone sheet over a dimmed empty area, climbs a rung.
 */
async function overDrawnPage({ root }: TemporaryRepo) {
	const style = await seedReferences(root, ['StyleDesktop.png', 'StylePhone.png']);
	const args = [
		...style.flatMap((picture) => ['--style', picture]),
		...(await seedOldScreen(root))
	];
	const { result } = await designPage(root, 'WorkbenchSwitcherDialog', args);
	expect(tried(result)).toEqual([
		'content haiku passed',
		'desktop sonnet check failed, check failed',
		'desktop opus passed',
		'phone haiku check failed, check failed',
		'phone sonnet passed'
	]);
	expect(reasons(result)[1]).toContain(
		'the page behind the dialog is empty: it lacks 2 of 2 texts of Workbench: "Open files"; "Run history"'
	);
	expect(reasons(result)[3]).toContain('a dimmed area covers');
	expect(result.behind).toMatchObject({ page: 'Workbench' });
	expect(result.behind.saved).toBeUndefined();
	expect(result.behind.shown.desktop).toBeGreaterThan(0.5);
	expect(result.scores.desktop.style).toBeGreaterThan(0.9);
	const drawing = await asked(root, result, 'step-desktop-1.json');
	expect(drawing).toContain('"Open files"; "Run history"');
	// No drawing is told to give the backdrop of a dialog one flat colour.
	expect(drawing).not.toContain('the backdrop behind a dialog included');
	const desktop = await board(root, result, 'Desktop.html');
	expect(desktop).toMatch(/data-behind[\s\S]*Open files[\s\S]*data-scrim/);
	const refused = await refusals(root);
	expect(await refused([...args, '--over', 'NoSuchPage'])).toContain(
		'No approved design is available for NoSuchPage'
	);
}

/** A dialog is drawn over its page, never over an empty backdrop: each way the page is had. */
export const pagesBehind: [string, (repo: TemporaryRepo) => Promise<void>][] = [
	['the saved design of its page, laid under a scrim by the command', overSavedPage],
	['its page drawn from the old screen when no design of it is saved', overDrawnPage]
];

export const dialogOver = (_: string, run: (repo: TemporaryRepo) => Promise<void>) =>
	withTempRepo(run);
