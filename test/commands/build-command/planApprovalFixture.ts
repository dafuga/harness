import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { openSqlite } from '../../../src/adapters/development-tooling/openSqlite';
import { postPlanReview } from '../../../src/commands/development-tooling/build-command/planReviewPost';
import { publishedBuildPlan } from '../../../src/commands/development-tooling/build-command/publishedBuildPlan';
import type { PlanMarks } from '../../../src/commands/development-tooling/build-command/componentRegistry.types';
import { pngBytes } from '../../../src/commands/development-tooling/build-command/part-tester/pngBytes';

export const revision = 'a'.repeat(40);
export const reviewItem = 'pr7k2m9x4q';
/** A real RGBA crop with a gradient, as a browser saves one, large enough to need a thumbnail. */
export function cropPng(width: number, height: number) {
	const data = new Uint8Array(width * height * 4);
	for (let index = 0; index < width * height; index++)
		data.set([(index % width) & 255, (index / width) & 255, 128, 255], index * 4);
	return pngBytes({ width, height, data });
}
export const folder = (page: string) => `output/build-plans/${page}/run-test`;
const part = (name: string, image: string, usedBy: string[]) => ({
	name,
	description: name,
	usedBy,
	image
});

export function planResult(page: string) {
	return {
		name: page,
		designRevision: revision,
		approvalItem: 'designitem',
		main: [part(page, 'artboard-0.png', []), part('Header', 'main-0.png', [page])],
		shared: [
			part('Pill', 'shared-0.png', ['Header']),
			part('Title text', 'shared-1.png', ['Header'])
		],
		data: [],
		layout: []
	};
}

export const marks = (page: string): PlanMarks => ({
	schemaVersion: 1,
	page,
	package: '.',
	marks: [
		{ part: page, mark: 'page-specific' },
		{ part: 'Header', mark: 'page-specific' },
		{ part: 'Pill', mark: 'reuse-existing', component: 'Pill', owner: 'HubHomePage' },
		{ part: 'Title text', mark: 'new-shared', component: 'TitleText', owner: page }
	]
});

/** The tracker as `postPlanReview` asks it: no open review item, so one is added and flagged. */
export function fakeTracker(calls: string[][]) {
	return async (args: string[]) => {
		calls.push(args);
		if (args[0] === 'check') return JSON.stringify({ open: [], ignored: [] });
		if (args[0] === 'add')
			return JSON.stringify({ id: reviewItem, title: args[1], project: 'harness' });
		return '{}';
	};
}

/** A committed, published plan run for `page`, with its approved design saved beside it. */
export async function seedPlan(root: string, git: (...args: string[]) => string, page: string) {
	const run = folder(page);
	await mkdir(join(root, run), { recursive: true });
	await mkdir(join(root, 'designs/pages'), { recursive: true });
	const design = { decision: 'approved', revision, artboards: [{ path: 'designs/x/a.html' }] };
	await writeFile(join(root, 'designs/pages', page + '.json'), JSON.stringify(design));
	await writeFile(join(root, run, 'run.json'), JSON.stringify({ result: planResult(page) }));
	for (const [index, image] of ['artboard-0', 'main-0', 'shared-0', 'shared-1'].entries())
		await writeFile(join(root, run, image + '.png'), cropPng(800 + index * 40, 300));
	git('add', '.');
	git('commit', '-qm', 'chore: publish plan');
	const commit = git('rev-parse', 'HEAD');
	await writeFile(join(root, run, 'publication.json'), JSON.stringify({ commit }));
	await writeFile(join(root, run, 'shared-components.json'), JSON.stringify(marks(page)));
	return commit;
}

export async function reviewedPlan(root: string, git: (...args: string[]) => string, page: string) {
	const commit = await seedPlan(root, git, page);
	const calls: string[][] = [];
	const plan = (await publishedBuildPlan(root, page))!;
	await postPlanReview(root, plan, { call: fakeTracker(calls), marks: marks(page) });
	git('add', '.');
	git('commit', '-qm', 'chore: plan review');
	const review = JSON.parse(await readFile(join(root, folder(page), 'review.json'), 'utf8'));
	return {
		commit,
		calls,
		question: review.question as string,
		plan: (await publishedBuildPlan(root, page))!
	};
}

export const answer = (question: string, answer = 'Approve', by = 'Daniel', resolved = true) => ({
	id: reviewItem,
	project: 'harness',
	resolved,
	needs_daniel: !resolved,
	answered_by: resolved ? by : null,
	answer: resolved ? answer : null,
	question
});
export const pilot = 'approved for Daniel (pilot rule)';

export const draftOp = (question: string) => ({
	needs_daniel: 0,
	resolved: 0,
	question: null,
	chief_review: JSON.stringify({ mode: 'review', fields: { question, needs_daniel: 1 } })
});

export const releaseOp = (question: string) => ({
	needs_daniel: 1,
	resolved: 0,
	question,
	chief_review: null,
	chief_answer: null
});

export const answerOp = (text = 'Approve', by = 'Daniel', chiefAnswer?: string) => ({
	resolved: 1,
	needs_daniel: 0,
	answered_by: by,
	answer: text,
	...(chiefAnswer ? { chief_review: null, chief_answer: chiefAnswer } : {})
});

const opsTable =
	'CREATE TABLE ops (item_id TEXT NOT NULL, hlc TEXT NOT NULL, fields TEXT NOT NULL)';
const addOp = 'INSERT INTO ops(item_id, hlc, fields) VALUES (?, ?, ?)';

/** A tracker database of the test's own, in the rollback journal the NUC's tracker uses. */
export function trackerHistoryDb(dir: string, ops: object[]) {
	const path = join(dir, 'tracker.db');
	const db = openSqlite(path);
	db.exec('PRAGMA journal_mode = delete');
	db.exec(opsTable);
	const add = db.prepare(addOp);
	ops.forEach((op, at) => add.run(reviewItem, String(at).padStart(4, '0'), JSON.stringify(op)));
	db.close();
	return path;
}

/** A tracker write that does not end: a second connection holds the database until released. */
export function lockTrackerDb(path: string) {
	const writer = openSqlite(path);
	writer.exec('BEGIN EXCLUSIVE');
	return () => {
		writer.exec('ROLLBACK');
		writer.close();
	};
}

const noteWrite = `
const { DatabaseSync } = require('node:sqlite');
const { existsSync, readFileSync } = require('node:fs');
const [path, signal] = process.argv.slice(1);
const db = new DatabaseSync(path);
db.exec('BEGIN EXCLUSIVE');
db.prepare(${JSON.stringify(addOp)}).run('another-item', '9999', '{"note":"build inventory"}');
console.log('locked');
const poll = setInterval(() => {
	if (!existsSync(signal)) return;
	clearInterval(poll);
	setTimeout(() => (db.exec('COMMIT'), db.close()), Number(readFileSync(signal, 'utf8')));
}, 10);`;

/**
 * Another process writing a note, as the tracker service does: resolves once it holds the
 * database. `finishIn` is synchronous, so the write is still open when the caller reads next.
 */
export function trackerWriteInProgress(path: string) {
	const signal = path + '.finish';
	const child = spawn(process.execPath, ['--no-warnings', '-e', noteWrite, path, signal], {
		stdio: ['ignore', 'pipe', 'inherit']
	});
	const done = new Promise<void>((resolve, reject) => {
		child.once('error', reject);
		child.once('exit', (code) =>
			code === 0 ? resolve() : reject(new Error(`The fixture write exited ${code}.`))
		);
	});
	const finishIn = (ms: number) => writeFileSync(signal, String(ms));
	return new Promise<{ done: Promise<void>; finishIn: typeof finishIn }>((resolve, reject) => {
		child.stdout.once('data', () => resolve({ done, finishIn }));
		done.catch(reject);
	});
}
