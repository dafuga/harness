import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect } from 'vitest';
import { runHarness } from './cli';
import { referenceProviders, seedReferences } from './design-reference-fixture';
import type { Tried } from './design-reference-run.types';
import type { TemporaryRepo } from './temporary.types';

/**
 * Each model rung as "stage model outcome", the model by its family name; the outcome of a
 * second try on the same rung follows the first after a comma.
 */
export function tried(result: { attempts: Tried[] }) {
	const rungs: string[] = [];
	for (const a of result.attempts)
		if ((a.try ?? 1) > 1) rungs[rungs.length - 1] += ', ' + a.outcome;
		else rungs.push([a.stage, a.model.split('-')[1], a.outcome].join(' '));
	return rungs;
}

/** Why the first try of each rung failed, in order; a try that passed has no reason. */
export const reasons = (result: { attempts: Tried[] }) =>
	result.attempts.filter((a) => (a.try ?? 1) === 1).map((a) => a.reason ?? '');

/** The hashes of the pictures one model call of a run was sent. */
export const sentImages = async (root: string, result: { run: string }, step: string) =>
	JSON.parse(await readFile(join(root, result.run, step), 'utf8')).inputs.images as string[];

/** Whether a run kept the picture of one drawn attempt as a PNG. */
export const stepIsPng = async (root: string, result: { run: string }, file: string) =>
	(await readFile(join(root, result.run, file))).subarray(1, 4).toString() === 'PNG';

/** The paths of the files a receipt lists. */
export const paths = (files: { path: string }[]) => files.map((file) => file.path);

/**
 * A drawing model gets the style picture of its layout and the inventory as text, never the old
 * screen, and is told the picture sets the look only.
 */
export async function checkStyledCalls(
	root: string,
	result: { run: string },
	calls: Record<string, unknown>[]
) {
	const old = await sentImages(root, result, 'step-content-1.json');
	for (const layout of ['desktop', 'phone']) {
		const first = calls.find((call) => call.layout === layout);
		const step = 'step-' + layout + '-1.json';
		expect(first).toMatchObject({ look: true, closely: false, inventory: true });
		expect(first).toMatchObject({ images: ['image/jpeg'], source: false });
		expect(await sentImages(root, result, step)).toHaveLength(1);
		expect(await sentImages(root, result, step)).not.toEqual(old);
	}
}

/** The token block the tool wrote into the desktop and the phone artboard of a canvas. */
export const tokenStyles = (root: string, canvas: string) =>
	Promise.all(
		['Desktop', 'Phone'].map(async (board) => {
			const html = await readFile(join(root, 'designs', canvas, board + '.html'), 'utf8');
			return /<style data-design-tokens>[\s\S]*?<\/style>/.exec(html)?.[0] ?? '';
		})
	);

/** Run `harness design page` against the fake provider; the result and each provider call. */
export async function designPage(root: string, name: string, args: string[], queue = {}) {
	const env = { ...(await referenceProviders(root)), ...queue };
	const run = await runHarness(
		['design', 'page', name, '--budget-usd', '1', '--json', ...args],
		root,
		true,
		env
	);
	const calls = (await readFile(join(root, 'fixture-bin/calls.log'), 'utf8'))
		.trim()
		.split('\n')
		.map((line) => JSON.parse(line));
	return { result: JSON.parse(run.stdout), calls };
}

/** What `harness design page ExamplePage` prints when it refuses its arguments. */
export async function refusals(root: string) {
	const env = await referenceProviders(root);
	return async (args: string[]) =>
		(await runHarness(['design', 'page', 'ExamplePage', ...args], root, false, env)).stderr;
}

/** Draw a page from its own desktop and phone reference pictures. */
export async function draw(root: string, extra: string[] = [], name = 'ExamplePage', queue = {}) {
	const refs = await seedReferences(root, ['ExampleDesktop.png', 'ExamplePhone.png']);
	const args = [...extra, ...refs.flatMap((ref) => ['--reference', ref])];
	return designPage(root, name, args, queue);
}

/** The screen as it is today: its picture in the old look and a piece of its source. */
export async function seedOldScreen(root: string) {
	const [picture] = await seedReferences(root, ['OldQuota.png']);
	const source = join('refs', 'QuotaDialog.svelte');
	await writeFile(
		join(root, source),
		'<!-- quota-source-marker --><h2>Quota for this week</h2><button>Raise limit</button>\n'
	);
	return ['--content', picture, '--content', source];
}

/** A screen known from its source alone: every text it shows is filled from data. */
export async function seedTemplateSource(root: string) {
	const source = join('refs', 'ComputerDetail.svelte');
	await mkdir(join(root, 'refs'), { recursive: true });
	await writeFile(
		join(root, source),
		'<!-- computer-source-marker --><h2>{computer.name}</h2><p>CPU {cpu}% / {cpuTarget}% target</p><p>{plan.title}</p><button>Stop session</button>\n'
	);
	return ['--content', source];
}

/**
 * Commit a canvas with a desktop and a phone artboard in the approved look, its colours held as
 * tokens on :root, and save it as the approved design of HubTasksPage the way `harness design
 * page` does after a review.
 */
export async function seedSavedDesign({ root, git }: TemporaryRepo) {
	const boards = ['TasksDesktop.html', 'TasksPhone.html'];
	const size = (file: string) => (file.includes('Phone') ? '390x844' : '1440x960');
	await mkdir(join(root, 'designs/hub'), { recursive: true });
	await mkdir(join(root, 'designs/pages'), { recursive: true });
	for (const file of boards)
		await writeFile(
			join(root, 'designs/hub', file),
			`<!doctype html><html><head><meta name="artboard-size" content="${size(file)}"><style>:root{--ink:#111;--paper:#eeeeee;--card:rgb(200,220,250);--primary:#f3c33b}:root[data-theme="dark"]{--ink:#eee}body{margin:0;background:var(--paper)}</style></head><body><div style="margin:10%;height:300px;background:var(--card)">Tasks</div></body></html>\n`
		);
	const artboards = boards.map((file) => ({ file, title: file.replace('.html', '') }));
	await writeFile(
		join(root, 'designs/hub/canvas.json'),
		JSON.stringify({ schemaVersion: 1, title: 'Hub', artboards }) + '\n'
	);
	git('add', 'designs');
	git('commit', '-q', '-m', 'chore: approved hub designs');
	const saved = {
		version: 1,
		page: 'HubTasksPage',
		decision: 'approved',
		approvalItem: 'fixture-item',
		revision: git('rev-parse', 'HEAD'),
		artboards: boards.map((file) => ({
			name: file.replace('.html', ''),
			path: 'designs/hub/' + file,
			blob: git('rev-parse', 'HEAD:designs/hub/' + file)
		})),
		library: []
	};
	await writeFile(join(root, 'designs/pages/HubTasksPage.json'), JSON.stringify(saved) + '\n');
	return saved.artboards.map((board) => board.path);
}

/** The saved canvas, its pictures, and the evidence kept of the first desktop and phone calls. */
export async function checkCanvas(
	root: string,
	result: { run: string; pictures: string[]; artboards: unknown[] }
) {
	expect(await sentImages(root, result, 'step-desktop-1.json')).toHaveLength(1);
	expect(await stepIsPng(root, result, 'step-phone-1.png')).toBe(true);
	const canvas = JSON.parse(await readFile(join(root, 'designs/example-page/canvas.json'), 'utf8'));
	expect(canvas.artboards).toEqual([
		{ file: 'Desktop.html', title: 'Example: desktop' },
		{ file: 'Phone.html', title: 'Example: phone' }
	]);
	const desktop = await readFile(join(root, 'designs/example-page/Desktop.html'), 'utf8');
	expect(desktop).toContain('content="1440x960"');
	expect(desktop).not.toContain('<script');
	const phone = await readFile(join(root, 'designs/example-page/Phone.html'), 'utf8');
	expect(phone).not.toContain('width:900px');
	expect(result.artboards).toHaveLength(2);
	expect(result.pictures).toHaveLength(2);
	for (const picture of result.pictures)
		expect((await readFile(join(root, picture))).subarray(1, 4).toString()).toBe('PNG');
}
