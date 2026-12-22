import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { checkGit } from '../../../../../scripts/shared-checks/checkGit';
import { commandOutput } from './landFactoryProcess';

export const typesPrefix = 'types:';
const limit = 10 * 60_000;

/** One entry per type error, without its position, because unrelated edits move lines. */
function typeProblems(text: string): string[] {
	const found: string[] = [];
	for (const line of text.split('\n')) {
		const tsc = /^(.+?)\(\d+,\d+\): (error TS\d+: .+)$/.exec(line);
		const svelte = /^\d+ ERROR "(.+?)" \d+:\d+ (.+)$/.exec(line);
		const match = tsc ?? svelte;
		if (match) found.push(`${match[1]}: ${match[2]}`);
	}
	return found;
}

/** Errors the change adds. The same error twice counts twice. */
function added(head: readonly string[], base: readonly string[]): string[] {
	const left = [...base];
	return head.filter((problem) => {
		const index = left.indexOf(problem);
		if (index >= 0) left.splice(index, 1);
		return index < 0;
	});
}

async function runTypes(root: string, id: string) {
	const name = id.slice(typesPrefix.length);
	const api = name === 'api';
	const cwd = api || name === 'root' ? root : join(root, 'packages', name);
	const command = api ? ['scripts/build-api.ts', '--types-only'] : ['run', 'typecheck'];
	const { ok, text } = await commandOutput('bun', command, cwd, limit);
	return { ok, text: text.trim(), problems: ok ? [] : typeProblems(text) };
}

async function atCommit<T>(root: string, commit: string, work: () => Promise<T>): Promise<T> {
	const head = checkGit(root, ['rev-parse', 'HEAD']);
	checkGit(root, ['checkout', '-q', '--detach', commit]);
	try {
		return await work();
	} finally {
		checkGit(root, ['checkout', '-q', '--detach', head]);
	}
}

const row = (id: string, error?: string) => ({ id, kind: 'code', ...(error ? { error } : {}) });
const shorten = (problems: readonly string[]) => problems.join('\n').slice(0, 1200);

/** The published API types build without Bun's own, so no workspace type check covers them. */
function withApiTypes(root: string, ids: readonly string[]) {
	const built = existsSync(join(root, 'scripts', 'build-api.ts'));
	return built ? [...ids, typesPrefix + 'api'] : ids;
}

/** Type checks of the change, and of the base where the change has errors. */
export async function checkTypes(root: string, ids: readonly string[], base: string) {
	const checkAll = (wanted: readonly string[]) =>
		Promise.all(wanted.map(async (id) => ({ id, ...(await runTypes(root, id)) })));
	const checked = await checkAll(withApiTypes(root, ids));
	const rows = checked.filter((result) => result.ok).map(({ id }) => row(id));
	const failed = checked.filter((result) => !result.ok);
	// A failure without a readable error is a broken check, so nothing can excuse it.
	const broken = failed.filter((result) => !result.problems.length);
	rows.push(...broken.map(({ id, text }) => row(id, text.slice(-600) || 'Types failed')));
	const readable = failed.filter((result) => result.problems.length);
	if (!readable.length) return { rows, baseline: [] };
	const old = await atCommit(root, base, () => checkAll(readable.map((result) => result.id)));
	const baseline = readable.map(({ id, problems }, index) => {
		const fresh = added(problems, old[index].problems);
		rows.push(row(id, shorten(fresh.length ? fresh : problems)));
		return row(id, fresh.length ? undefined : shorten(old[index].problems));
	});
	return { rows, baseline };
}
