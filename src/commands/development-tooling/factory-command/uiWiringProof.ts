// @harness-uid u_kw7hf3onif
import { execFileSync } from 'node:child_process';
import { isDeepStrictEqual } from 'node:util';
import { prototypeWiringPath } from './UIPlanFactory/prototypeUiWiringInventory';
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
	if (git('rev-parse', '--verify', commit + '^{commit}').trim() !== commit) throw Error();
	const entry = git('ls-tree', '-z', commit, '--', path);
	const id = /^100(?:644|755) blob ([a-f0-9]+)\t/.exec(entry)?.[1];
	if (!id || entry.split('\t')[1] !== path + '\0') throw Error();
	return git('cat-file', 'blob', id);
}
function verify(root: string, plan: z.infer<typeof wiring>) {
	const issues = [...plan.issues];
	coverage(plan.inventory, plan, issues);
	if (issues.length) throw Error();
	for (const row of plan.bindings) {
		const { module, moduleSha256, definitionSha256 } = row;
		if (!isDeepStrictEqual(resolveOwner(root, row), { module, moduleSha256, definitionSha256 }))
			throw Error();
	}
	return plan;
}
function committedPlan(root: string, commit: string, input: Record<string, unknown>) {
	const path = z
		.string()
		.regex(/^(?:[\w-]+\/)*plan\.json$/)
		.parse(input.planPath);
	const raw = pinned(root, commit, path);
	if (digest(raw) !== input.planSha256) throw Error();
	const data = JSON.parse(raw);
	if (input.approvedPlan && !isDeepStrictEqual(input.approvedPlan, data)) throw Error();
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
	if (approved && approved.name !== target) throw Error();
	const sidecar = prototypeWiringPath(input, approved);
	if (!sidecar) return wiring.parse(approved?.uiWiring);
	const path = z
		.string()
		.regex(/^(?:[\w-]+\/)*ui-wiring\.json$/)
		.parse(sidecar);
	const ownerCommit = mappingCommit(root, commit, input);
	const plan = wiring.parse(JSON.parse(pinned(root, ownerCommit, path)));
	if (approved?.uiWiring && !isDeepStrictEqual(plan, approved.uiWiring)) throw Error();
	return plan;
}
export function readWiring(root: string, input: Record<string, unknown>) {
	try {
		const commit = revision.parse(input.planCommit);
		const plan = selection(root, commit, input);
		if (plan.target !== (input.buildName ?? input.name)) throw Error();
		return verify(root, plan);
	} catch {
		throw Object.assign(
			Error(
				'UI wiring missing, unresolved or stale. Review the committed plan and factory modules.'
			),
			{ code: 'INVALID_BUILD_REQUEST' }
		);
	}
}
