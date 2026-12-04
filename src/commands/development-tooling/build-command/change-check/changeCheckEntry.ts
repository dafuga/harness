// @harness-uid u_kw7hf3onif
import { spawnSync } from 'node:child_process';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import type { ChangeCause, ChangeGroup, ChangeRan, ChangeVerdict } from '../buildChange.types';
import type { ChangeFlags as Flags, Runner } from './changeCheckEntry.types';
import { exampleBreaks, hasPageExample } from './exampleCompat';
import { examplesSource } from './exampleSources';
import { propBreaks } from './propCompat';

const text = { type: 'string' } as const;
const options = {
	...{ base: text, target: text, added: text, existing: text, users: text },
	...{ report: text, then: text, page: text },
	shared: { type: 'boolean' }
} as const;
const files = (list?: string) => (list ?? '').split(',').filter(Boolean);
const workspaceOf = (file: string) => /^(packages\/[^/]+)\//.exec(file)?.[1] ?? '';

/** One run for the files of one workspace, through its test entrypoint; a root test under Vitest. */
function testArgv(workspace: string, tests: string[]) {
	const inside = tests.map((file) => file.slice(workspace.length + 1));
	return workspace
		? ['bun', 'run', '--cwd', workspace, 'test:unit', ...inside]
		: ['bun', 'x', 'vitest', 'run', ...tests];
}

const passes: Runner = (argv, repo) =>
	spawnSync(argv[0], argv.slice(1), { cwd: repo, stdio: 'inherit' }).status === 0;

/** Each file's result: one run when all pass, then file by file to name the ones that do not. */
function runTests(tests: string[], group: ChangeGroup, repo: string, run: Runner): ChangeRan[] {
	const workspaces = [...new Set(tests.map(workspaceOf))];
	return workspaces.flatMap((workspace) => {
		const own = tests.filter((file) => workspaceOf(file) === workspace);
		const all = run(testArgv(workspace, own), repo);
		return own.map((file) => {
			const alone = all || (own.length > 1 && run(testArgv(workspace, [file]), repo));
			return { file, group, result: alone ? ('pass' as const) : ('fail' as const) };
		});
	});
}

/** Existing test files the working folder holds differently from the commit the build started on. */
function altered(repo: string, base: string, frozen: string[]) {
	if (!frozen.length) return [];
	const diff = spawnSync('git', ['diff', '--name-only', base, '--', ...frozen], {
		cwd: repo,
		encoding: 'utf8'
	});
	return diff.status === 0 ? diff.stdout.split('\n').filter(Boolean) : frozen;
}

/** A file as the commit the build started on holds it; a folder is no file. */
const atBase = (repo: string, base: string) => async (path: string) => {
	const blob = ['cat-file', 'blob', `${base}:${path}`];
	const shown = spawnSync('git', blob, { cwd: repo, encoding: 'utf8' });
	return shown.status === 0 ? shown.stdout : undefined;
};
const inTree = (repo: string) => (path: string) =>
	readFile(resolve(repo, path), 'utf8').catch(() => undefined);

/**
 * A shared unit as the build started on it and as the worker left it, and each as its examples
 * read, followed into the companion modules that may hold them.
 */
async function sides(repo: string, { base, target }: Flags) {
	const [read, readAfter] = [atBase(repo, base), inTree(repo)];
	const [before, after] = [await read(target), (await readAfter(target)) ?? ''];
	const examples = {
		before: await examplesSource(target, read),
		after: (await examplesSource(target, readAfter)) ?? ''
	};
	return { before, after, examples };
}

/**
 * What an edit of a shared unit may not do: change the example an earlier page is judged with,
 * lose a prop, or, extending the unit for a page, leave that page without an example of its own.
 */
async function sharedRefusal(
	flags: Flags,
	repo: string
): Promise<[ChangeCause, string] | undefined> {
	const { target, page } = flags;
	const { before, after, examples } = await sides(repo, flags);
	const fixtures =
		page && examples.before !== undefined ? exampleBreaks(examples.before, examples.after) : [];
	if (fixtures.length)
		return [
			'frozen',
			`the examples of the pages built before are read-only, but these changed: ${fixtures.join(', ')}`
		];
	const breaks = before === undefined ? [] : propBreaks(before, after);
	if (breaks.length) return ['compat', `${target}: ${breaks.join('; ')}`];
	if (!page || hasPageExample(examples.after, page)) return undefined;
	return [
		'rows',
		`${target} exports no examples.${page}: add ${page} to \`export const examples\`, the props that reproduce this page's crop`
	];
}

/** Before any test runs: an existing test or example that changed, or a shared unit that lost a prop. */
async function refused(flags: Flags, repo: string): Promise<[ChangeCause, string] | undefined> {
	const changed = altered(repo, flags.base, [...flags.existing, ...flags.users]);
	if (changed.length)
		return ['frozen', `existing tests are read-only, but these changed: ${changed.join(', ')}`];
	return flags.shared ? sharedRefusal(flags, repo) : undefined;
}

/** Run every test file, then the shared tester; the first failing group names the cause. */
function tested(
	flags: Flags,
	repo: string,
	ran: ChangeRan[],
	run: Runner
): [ChangeCause, string] | undefined {
	const order: [ChangeGroup, string[], ChangeCause][] = [
		['existing', flags.existing, 'existing'],
		['users', flags.users, 'compat'],
		['added', flags.added, 'added']
	];
	for (const [group, tests] of order) ran.push(...runTests(tests, group, repo, run));
	const bad = (group: ChangeGroup) =>
		ran.filter((row) => row.group === group && row.result === 'fail').map((row) => row.file);
	const failed = order.find(([group]) => bad(group).length);
	if (failed) return [failed[2], `${bad(failed[0]).join(', ')} failed after the edit`];
	if (flags.then && !run(JSON.parse(flags.then) as string[], repo))
		return ['rows', 'the shared tester did not pass the new rows'];
	return undefined;
}

/**
 * The check of one edit task, run in the task's working folder at the worker's files. Existing
 * tests must be byte-unchanged and pass, a shared unit must keep its props, every user's tests
 * must pass, and then the shared tester (--then, its argv as JSON) judges the new rows. With
 * --page the edit extends a shared layout part for that page: the example of every earlier page
 * must stay as written, and the page must get one of its own.
 */
export async function changeCheck(
	argv: string[],
	repo = process.cwd(),
	run: Runner = passes
): Promise<number> {
	const { values } = parseArgs({ args: argv, options });
	const { base, target, shared, then, page } = values;
	if (!base || !target) return (console.log('CHANGE CHECK: give --base and --target.'), 2);
	const [existing, users, added] = [values.existing, values.users, values.added].map(files);
	const flags: Flags = { base, target, shared, then, page, existing, users, added };
	const report = values.report ? resolve(repo, values.report) : undefined;
	// A report left by an earlier round must not be read as this round's.
	await clearReport(report);
	const ran: ChangeRan[] = [];
	const failure = (await refused(flags, repo)) ?? tested(flags, repo, ran, run);
	const verdict = failure
		? { cause: failure[0], detail: failure[1], ran }
		: { detail: `${ran.length} test files passed and no existing test changed`, ran };
	await writeReport(report, verdict);
	console.log(`CHANGE CHECK ${failure ? `FAIL (${failure[0]})` : 'PASS'}: ${verdict.detail}`);
	return failure ? 1 : 0;
}

const clearReport = async (report?: string) => {
	if (report) await rm(report, { force: true });
};

async function writeReport(report: string | undefined, verdict: ChangeVerdict) {
	if (!report) return;
	await mkdir(dirname(report), { recursive: true });
	await writeFile(report, JSON.stringify(verdict, null, '\t') + '\n');
}

if (import.meta.main) process.exit(await changeCheck(process.argv.slice(2)));
