// @harness-uid u_kw7hf3onif
import { execFileSync } from 'node:child_process';
import { isDeepStrictEqual } from 'node:util';
import { z } from 'zod';
import { wiring, coverage } from './uiWiringPlan';
import { resolveOwner, digest } from './uiWiringRegistry';

function pinned(root: string, commit: string, path: string) {
	const git = (...args: string[]) =>
		execFileSync('git', ['--no-replace-objects', '--literal-pathspecs', ...args], {
			cwd: root,
			encoding: 'utf8',
			timeout: 5000,
			maxBuffer: 4 * 1024 * 1024,
			stdio: ['ignore', 'pipe', 'pipe'],
			env: {
				PATH: process.env.PATH,
				GIT_ALLOW_PROTOCOL: '',
				GIT_NO_LAZY_FETCH: '1',
				GIT_CONFIG_NOSYSTEM: '1',
				GIT_CONFIG_GLOBAL: '/dev/null'
			}
		});
	if (git('rev-parse', '--verify', commit + '^{commit}').trim() !== commit)
		throw Error(`planCommit ${commit} not found in git repository`);
	const entry = git('ls-tree', '-z', commit, '--', path);
	const id = /^100(?:644|755) blob ([a-f0-9]+)\t/.exec(entry)?.[1];
	if (!id || entry.split('\t')[1] !== path + '\0')
		throw Error(`committed file "${path}" not found at commit ${commit.slice(0, 12)}`);
	return git('cat-file', 'blob', id);
}
function verify(root: string, plan: z.infer<typeof wiring>) {
	const issues = [...plan.issues];
	coverage(plan.inventory, plan, issues);
	if (issues.length)
		throw Error(`plan wiring/coverage issues: ${issues.slice(0, 3).join('; ')}`);
	for (const row of plan.bindings) {
		const expected = {
			module: row.module,
			moduleSha256: row.moduleSha256,
			definitionSha256: row.definitionSha256
		};
		let actual: ReturnType<typeof resolveOwner>;
		try {
			actual = resolveOwner(root, row);
		} catch (err) {
			const why = err instanceof Error && err.message.trim() ? `: ${err.message.trim()}` : '';
			throw Error(`unresolved binding "${row.prop}" (${row.factory}.${row.step})${why}`);
		}
		if (!isDeepStrictEqual(actual, expected)) {
			throw Error(
				`stale binding "${row.prop}" (${row.factory}.${row.step}): expected module=${String(expected.moduleSha256 ?? 'null').slice(0, 12)} def=${String(expected.definitionSha256 ?? 'null').slice(0, 12)}, got module=${String(actual.moduleSha256 ?? 'null').slice(0, 12)} def=${String(actual.definitionSha256 ?? 'null').slice(0, 12)}`
			);
		}
	}
	return plan;
}
function committedPlan(root: string, commit: string, input: Record<string, unknown>) {
	const path = z
		.string()
		.regex(/^(?:[\w-]+\/)*plan\.json$/)
		.parse(input.planPath);
	const raw = pinned(root, commit, path);
	const actualSha = digest(raw);
	if (actualSha !== input.planSha256)
		throw Error(
			`planSha256 mismatch for "${path}": expected ${String(input.planSha256 ?? '').slice(0, 12)}, committed ${actualSha.slice(0, 12)}`
		);
	const data = JSON.parse(raw);
	if (input.approvedPlan && !isDeepStrictEqual(input.approvedPlan, data))
		throw Error(`approvedPlan in input differs from committed "${path}" at ${commit.slice(0, 12)}`);
	return z.object({ name: z.string(), uiWiring: z.unknown().optional() }).parse(data);
}
const revision = z.string().regex(/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/);
function mappingCommit(root: string, commit: string, input: Record<string, unknown>) {
	const other = revision.parse(input.wiringCommit ?? commit);
	if (other !== commit) committedPlan(root, other, input);
	return other;
}
function selection(root: string, commit: string, input: Record<string, unknown>) {
	const target = input.buildName ?? input.name;
	const approved = input.planPath === undefined ? undefined : committedPlan(root, commit, input);
	if (approved && approved.name !== target)
		throw Error(`committed plan name "${approved.name}" differs from target "${String(target)}"`);
	if (!input.wiringPath) return wiring.parse(approved?.uiWiring);
	const path = z
		.string()
		.regex(/^(?:[\w-]+\/)*ui-wiring\.json$/)
		.parse(input.wiringPath);
	const ownerCommit = mappingCommit(root, commit, input);
	const plan = wiring.parse(JSON.parse(pinned(root, ownerCommit, path)));
	if (approved?.uiWiring && !isDeepStrictEqual(plan, approved.uiWiring))
		throw Error(`committed ui-wiring "${path}" differs from approvedPlan.uiWiring`);
	return plan;
}
export function readWiring(root: string, input: Record<string, unknown>) {
	try {
		const commit = z
			.string()
			.regex(/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/)
			.parse(input.planCommit);
		const plan = selection(root, commit, input);
		const target = input.buildName ?? input.name;
		if (plan.target !== target)
			throw Error(`wiring target "${plan.target}" differs from build target "${String(target)}"`);
		return verify(root, plan);
	} catch (error) {
		const detail =
			error instanceof Error && error.message.trim() ? ` (${error.message.trim()})` : '';
		throw Object.assign(
			Error(
				`UI wiring missing, unresolved or stale${detail}. Review the committed plan and factory modules.`
			),
			{ code: 'INVALID_BUILD_REQUEST' }
		);
	}
}
