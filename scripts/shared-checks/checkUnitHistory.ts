import { referencePath } from './checkUnitReferences';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { hostname } from 'node:os';
import { join, resolve } from 'node:path';
import { checkGit } from './checkGit';
import type { Receipt, UnitJob } from './checkUnitProtocol.types';
import { dependencies, graph } from './checkUnitGraph';

export function branchState(root: string) {
	const branch = checkGit(root, ['branch', '--show-current']);
	const head = checkGit(root, ['rev-parse', 'HEAD']);
	const home = resolve(
		root,
		checkGit(root, ['rev-parse', '--git-common-dir']),
		'harness-unit-results'
	);
	const key = createHash('sha256')
		.update(branch || head)
		.digest('hex');
	const file = join(home, 'branches', key + '.json');
	const last = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')).head : undefined;
	let changed: string[] | undefined;
	if (last && /^[a-f0-9]{40}$/.test(last)) {
		try {
			changed = checkGit(root, ['diff', '--no-renames', '--name-only', '-z', last, head])
				.split('\0')
				.filter(Boolean);
		} catch {
			changed = undefined;
		}
	}
	return { branch, head, home, file, last, changed };
}
export function allPassed(jobs: UnitJob[], rows: Receipt[]) {
	const expected = new Set(jobs.map((j) => j.id));
	return (
		expected.size === jobs.length &&
		rows.every((row) => !row.error && expected.delete(row.id)) &&
		!expected.size
	);
}
export function recordBranch(state: ReturnType<typeof branchState>) {
	const { home, file, branch, head } = state;
	if (!branch) return;
	mkdirSync(join(home, 'branches'), { recursive: true });
	const tmp = file + '.' + randomUUID();
	writeFileSync(
		tmp,
		JSON.stringify({ branch, head, host: hostname(), at: new Date().toISOString() })
	);
	renameSync(tmp, file);
}
export function resultKeys(root: string, jobs: UnitJob[]) {
	const tracked = checkGit(root, ['ls-files', '--stage', '-z']).split('\0');
	const hashes = new Map<string, string>();
	for (const record of tracked) {
		const [metadata, path] = record.split('\t');
		if (path && metadata) hashes.set(path, metadata);
	}
	const paths = [...hashes.keys()];
	const imports = graph(root, paths);
	return cacheKeys(imports, hashes, jobs);
}

export function cacheKeys(
	imports: Map<string, string[]>,
	hashes: Map<string, string>,
	jobs: UnitJob[]
) {
	const shared = [...hashes.keys()].filter((p) =>
		/^(bun.lock|package.json|scripts\/shared-checks\/checkUnit|packages\/hub\/(playwright|tests\/(units\/[^/]+\.|e2e\/hub-(home|catalog))))/.test(
			p
		)
	);
	// The shared dependency closure is identical for every job. Stop local walks at its edges.
	const common = new Set(dependencies(imports, shared));
	const local = new Map(imports);
	const prefix = createHash('sha256');
	for (const file of common) {
		local.delete(file);
		prefix.update(file + '\0' + (hashes.get(file) ?? 'absent') + '\0');
	}
	const seed = prefix.digest('hex');
	return jobs.map((job) => {
		const hash = createHash('sha256').update(
			seed + process.platform + '-' + process.arch + '-' + job.id
		);
		const files = dependencies(local, job.files).filter((file) => !common.has(file));
		if (job.shot)
			files.push(
				referencePath + '/plan.json',
				referencePath + '/reference-crops.json',
				referencePath + '/reference-crops/' + job.id + '.png'
			);
		for (const file of files) hash.update(file + '\0' + (hashes.get(file) ?? 'absent') + '\0');
		return hash.digest('hex');
	});
}

export function treeUnitFile(home: string, tree: string, id: string): string {
	const key = createHash('sha256').update(id).digest('hex');
	return join(home, 'tree-passed', tree, key + '.json');
}

export function hasGreenTreeUnit(home: string, tree: string, id: string, design: boolean): boolean {
	const file = treeUnitFile(home, tree, id);
	if (!existsSync(file)) return false;
	try {
		const parsed = JSON.parse(readFileSync(file, 'utf8')) as {
			tree?: string;
			error?: string;
			designPassed?: boolean;
		};
		if (parsed.tree !== tree || parsed.error) return false;
		if (design && parsed.designPassed === false) return false;
		return true;
	} catch {
		return false;
	}
}

export function recordTreePassed(home: string, tree: string, rows: readonly Receipt[]): void {
	if (!/^[a-f0-9]{40}$/.test(tree)) return;
	const dir = join(home, 'tree-passed', tree);
	mkdirSync(dir, { recursive: true });
	for (const row of rows) {
		if (row.error) continue;
		if (row.designPassed === false) continue;
		writeFileSync(
			treeUnitFile(home, tree, row.id),
			JSON.stringify({
				id: row.id,
				tree,
				designPassed: row.designPassed,
				match: row.match,
				elapsedMs: row.elapsedMs,
				host: row.host
			})
		);
	}
}

export function recordSelection(
	state: ReturnType<typeof branchState>,
	info: {
		cache: string;
		files: Map<string, string>;
		rows: Receipt[];
		passed: boolean;
		partial: boolean;
		elapsedMs: number;
		tree?: string;
	}
) {
	mkdirSync(info.cache, { recursive: true });
	for (const row of info.rows) {
		if (
			!(row.host && row.id.startsWith('vitest:')) &&
			!row.error &&
			row.buildPassed === undefined &&
			info.files.has(row.id)
		)
			writeFileSync(info.files.get(row.id)!, state.head);
	}
	if (info.tree) recordTreePassed(state.home, info.tree, info.rows);
	writeFileSync(
		join(state.home, 'latest.json'),
		JSON.stringify({ passed: info.passed, at: new Date().toISOString(), ms: info.elapsedMs })
	);
	if (info.passed && !info.partial) recordBranch(state);
}
