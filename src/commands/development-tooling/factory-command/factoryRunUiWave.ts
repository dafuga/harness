import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { lstatSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { isDeepStrictEqual as equal } from 'node:util';
import type { FactoryJsonRecord as Row } from './factoryBuild.types';

const registry = 'component-registry.json';
const scope = /^(?:packages\/[\w-]+\/)?src\/(?:[\w-][\w.-]*\/)*[A-Za-z][\w]*\.svelte$/;
const digest = (text: string) => createHash('sha256').update(text).digest('hex');

function check(condition: unknown): asserts condition {
	if (!condition) throw Object.assign(new Error('Unverified UI wave'), { code: 'BUILD_CANCELLED' });
}

function record(value: unknown): Row {
	check(value && typeof value === 'object' && !Array.isArray(value));
	return value as Row;
}

function oid(value: unknown): string {
	check(typeof value === 'string' && /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(value));
	return value;
}

function repository(root: string, index: string) {
	return (args: string[], input?: string) => {
		const network = args[0] === 'ls-remote' || args[0] === 'push';
		const env = { ...process.env, GIT_INDEX_FILE: index, GIT_NO_LAZY_FETCH: '1',
			GIT_ALLOW_PROTOCOL: network ? 'file:https:ssh' : '', GIT_TERMINAL_PROMPT: '0' };
		try {
			const flags = ['--git-dir=.git', '--no-replace-objects', '--literal-pathspecs'];
			return execFileSync('git', [...flags, ...args], { cwd: root, env, input,
				timeout: network ? 60000 : 10000, encoding: 'utf8', stdio: 'pipe', maxBuffer: 8 * 1024 * 1024 });
		} catch {
			// Do not forward remote URLs, file contents or Git diagnostics.
			throw Object.assign(new Error('Could not verify UI wave in Git'), { code: 'BUILD_CANCELLED' });
		}
	};
}

function blob(git: ReturnType<typeof repository>, commit: string, path: string) {
	const entry = git(['ls-tree', '-z', commit, '--', path]);
	if (!entry) return undefined;
	const match = /^(100644|100755) blob ([a-f0-9]+)\t/.exec(entry);
	check(match && entry === match[0] + path + '\0');
	return { mode: match[1], id: match[2] };
}

function readJson(git: ReturnType<typeof repository>, commit: string, path: string, optional = false) {
	const file = blob(git, commit, path);
	if (!file && optional) return { components: {}, 'landed-parts': [] };
	check(file);
	return record(JSON.parse(git(['cat-file', 'blob', file.id])));
}

function verifyReceipt(git: ReturnType<typeof repository>, req: Row, base: string) {
	const initial = record(req['initial-receipt']);
	const receipt = readJson(git, base, 'build.json');
	const { commit, pushed, ...stored } = initial;
	check(pushed === undefined || pushed === true);
	check(equal(stored, receipt));
	check(commit === base);
	check(receipt.item === req.item && receipt.branch === req.branch);
	check(receipt.mock === false);
	check(receipt.file === 'build.json' && receipt.requestedBranch === req.branch && receipt.resumable !== false);
	check(!receipt.cancelled && !receipt.budgetExceeded);
	check(['initial', 'continue', 'in-progress', 'running'].includes(String(receipt.status)));
	return verifyPlan(git, req, receipt, base);
}

function verifyPlan(git: ReturnType<typeof repository>, req: Row, receipt: Row, base: string) {
	const plan = record(req.approvedPlan);
	const pin = oid(req.planCommit);
	check(receipt.from === pin && receipt.planCommit === pin && receipt.planPath === req.planPath);
	check(receipt.planSha256 === req.planSha256);
	check(receipt.name === req.buildName && plan.name === req.buildName);
	check(plan.schemaVersion === 1 && Array.isArray(plan.parts) && equal(plan.parts, receipt.parts));
	check(typeof req.planPath === 'string' && req.planPath.endsWith('/plan.json'));
	check(req.planPath.split('/').every(p => p && p !== '.' && p !== '..' && !p.includes('\\')));
	check(git(['rev-parse', '--verify', pin + '^{commit}']).trim() === pin);
	git(['merge-base', '--is-ancestor', pin, base]);
	const source = blob(git, pin, req.planPath);
	check(source);
	const text = git(['cat-file', 'blob', source.id]);
	check(digest(text) === req.planSha256 && equal(JSON.parse(text), plan));
	return plan.parts;
}

function preparedRows(req: Row, planned: unknown[]) {
	const prepared = req['prepared-targets'];
	const judge = req['judge-rows'];
	const review = record(req['part-review-result']);
	check(review.refused !== true && review.ok !== false && review.passed !== false);
	check(review.ok === true || review.passed === true);
	check(!Array.isArray(review.visualFailures) || !review.visualFailures.length);
	const results = review.results;
	check(Array.isArray(prepared) && prepared.length && Array.isArray(judge) && Array.isArray(results));
	check(prepared.length === judge.length && results.length === judge.length);
	const rows = prepared.map((row, i) => {
		const { part, path, target, planSha256 } = record(row);
		check(typeof part === 'string' && part.trim() && planned.includes(part));
		check(typeof path === 'string' && path === target && planSha256 === req.planSha256);
		check(scope.test(path) && path.endsWith('/' + row.componentName + '.svelte'));
		check(equal(judge[i], { ...row, status: 'pending-review' }));
		const result = record(results.find(r => r.part === part && r.target === path));
		check(result.testerPassed === true && result.eyeReviewPassed === true && result.ok !== false && result.passed !== false);
		return { part, path, planSha256 };
	});
	const parts = rows.map(r => r.part);
	check(new Set(parts).size === parts.length && equal(parts, req.parts));
	check(equal(parts, record(req['settled-plan']).remainingPartNames));
	return rows;
}

function testedCode(req: Row) {
	const code = req['ui-part-code'];
	const tests = record(req['module-test-result']);
	check(typeof code === 'string' && tests.ok === true && tests.passed === true && !tests.refused);
	const codeSha256 = digest(code);
	check(codeSha256 === tests.codeSha256);
	return { code, tests, codeSha256 };
}

function waveFiles(req: Row, rows: ReturnType<typeof preparedRows>, previous: Row) {
	const { code, tests, codeSha256 } = testedCode(req);
	const files = record(JSON.parse(code)).files;
	const paths = [...new Set(rows.map(r => r.path))];
	check(Array.isArray(files) && paths.length === files.length);
	check(tests.paths === undefined || equal(tests.paths, paths));
	check(tests.parts === undefined || equal(tests.parts, req.parts));
	check(tests.planSha256 === undefined || tests.planSha256 === req.planSha256);
	const writes = new Map<string, string>();
	for (const { path, content } of files) {
		check(paths.includes(path) && !writes.has(path) && typeof content === 'string' && content.trim());
		check(Buffer.from(content).toString() === content);
		writes.set(path, content);
	}
	const landed = previous['landed-parts'];
	check(Array.isArray(landed) && landed.every(p => typeof p === 'string'));
	const entries = rows.map(r => [r.part, { ...r, codeSha256, item: req.item }]);
	const components = { ...record(previous.components), ...Object.fromEntries(entries) };
	const next = { ...previous, components, 'landed-parts': [...new Set([...landed, ...rows.map(r => r.part)])] };
	writes.set(registry, JSON.stringify(next, null, 2) + '\n');
	return { writes, paths };
}

function buildTree(root: string, git: ReturnType<typeof repository>, base: string, writes: Map<string, string>) {
	git(['read-tree', base]);
	for (const [path, content] of writes) {
		let current = root;
		for (const part of path.split('/')) {
			current = join(current, part);
			check(!lstatSync(current, { throwIfNoEntry: false })?.isSymbolicLink());
		}
		const mode = blob(git, base, path)?.mode ?? '100644';
		const hash = oid(git(['hash-object', '-w', '--stdin'], content).trim());
		git(['update-index', '--add', '--cacheinfo', mode, hash, path]);
	}
	const tree = oid(git(['write-tree']).trim());
	const changed = git(['diff-tree', '--no-renames', '--name-only', '-r', '-z', base, tree]).split('\0').filter(Boolean);
	check(changed.includes(registry) && changed.every(path => writes.has(path)));
	return tree;
}

function publish(git: ReturnType<typeof repository>, ref: string, base: string, commit: string) {
	const url = git(['remote', 'get-url', '--push', '--all', 'origin']).replace(/\n$/, '');
	check(url && !url.includes('\n') && url + '\n' === git(['remote', 'get-url', '--all', 'origin']));
	const remote = () => git(['ls-remote', '--refs', '--', 'origin', ref]).trimEnd();
	check(remote() === base + '\t' + ref);
	check(!git(['worktree', 'list', '--porcelain', '-z']).split('\0').includes('branch ' + ref));
	git(['update-ref', '--no-deref', ref, commit, base]);
	try {
		const flags = ['--porcelain', '--no-follow-tags', '--recurse-submodules=no', '--force-with-lease=' + ref + ':' + base];
		const result = git(['push', ...flags, '--', 'origin', commit + ':' + ref]);
		check(/^ \t/m.test(result) && remote() === commit + '\t' + ref);
	} catch (error) {
		git(['update-ref', '--no-deref', ref, base, commit]);
		throw error;
	}
	check(git(['show-ref', '--hash', '--verify', ref]).trim() === commit);
}

function wave(root: string, req: Row, push: boolean) {
	const { item, branch } = req;
	check(typeof item === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/.test(item));
	check(branch === 'build/' + item && req.ref === undefined && req.receipt === undefined);
	check(req.remote === undefined || req.remote === 'origin');
	check(!push || (req.wave === true && req.remote === 'origin'));
	const base = oid(req.baseCommit);
	const ref = 'refs/heads/' + branch;
	const dir = mkdtempSync(join(tmpdir(), 'ui-wave-'));
	try {
		const git = repository(root, join(dir, 'index'));
		check(git(['show-ref', '--hash', '--verify', ref]).trim() === base);
		check(!git(['for-each-ref', '--format=%(symref)', ref]).trim());
		const rows = preparedRows(req, verifyReceipt(git, req, base));
		const { writes, paths } = waveFiles(req, rows, readJson(git, base, registry, true));
		const tree = buildTree(root, git, base, writes);
		const commit = push ? oid(req.commit) : oid(git(['commit-tree', tree, '-p', base, '-m', 'feat: land tested UI parts']).trim());
		check(git(['show', '-s', '--format=%H %P %T', commit]).trim() === [commit, base, tree].join(' '));
		if (push) publish(git, ref, base, commit);
		return { ok: true, branch, commit, paths, updated: rows.length };
	} catch {
		throw Object.assign(new Error('UI wave verification failed'), { code: 'BUILD_CANCELLED' });
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}

/** Prepare an unreferenced registry and source commit. Only the push action may publish it. */
export function updateUiRegistryAction(root: string, request: Row) {
	return wave(root, request, false);
}

/** Rebuild the expected tree independently before advancing either build ref. */
export function pushUiWaveAction(root: string, request: Row) {
	return wave(root, request, true);
}
