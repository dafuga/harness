// @harness-uid u_kw7hf3onif
import { execFileSync } from 'node:child_process';
import { isDeepStrictEqual } from 'node:util';
import { z } from 'zod';
import { wiring, coverage, missingFactories } from './uiWiringPlan';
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
		if (
			!isDeepStrictEqual(resolveOwner(root, row, plan.target), {
				module,
				moduleSha256,
				definitionSha256
			})
		)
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
	if (!input.wiringPath) return wiring.parse(approved?.uiWiring);
	const path = z
		.string()
		.regex(/^(?:[\w-]+\/)*ui-wiring\.json$/)
		.parse(input.wiringPath);
	const ownerCommit = mappingCommit(root, commit, input);
	const plan = wiring.parse(JSON.parse(pinned(root, ownerCommit, path)));
	if (approved?.uiWiring && !isDeepStrictEqual(plan, approved.uiWiring)) throw Error();
	return plan;
}
export function readWiring(root: string, request: Record<string, unknown>) {
	try {
		const input = request.planCommit === undefined ? planInputs(root, request) : request;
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

function planInputs(root: string, input: Record<string, unknown>): Record<string, unknown> {
	if (input.planPath === undefined) {
		if (input.wiringPath && input.planCommit) return input;
		throw Object.assign(
			Error(
				'Build requires planPath pointing to an approved committed plan.json. Run plan ui and review it first.'
			),
			{ code: 'INVALID_BUILD_REQUEST' }
		);
	}
	const path = z
		.string()
		.regex(/^(?:[\w-]+\/)*plan\.json$/)
		.parse(input.planPath);
	const planCommit = sourceCommit(root, input);
	const raw = pinned(root, planCommit, path);
	const planSha256 = digest(raw);
	const approvedPlan = JSON.parse(raw);
	if (
		(input.planSha256 !== undefined && input.planSha256 !== planSha256) ||
		(input.approvedPlan !== undefined && !isDeepStrictEqual(input.approvedPlan, approvedPlan))
	)
		throw Error(
			'Supplied plan differs from the committed plan. Review the current plan before building.'
		);
	return { ...input, from: planCommit, planCommit, planSha256, approvedPlan };
}

export function validateBuild(
	root: string,
	bag: Record<string, unknown>,
	input: Record<string, unknown>
) {
	const pins = planInputs(root, input);
	const plan = readWiring(root, pins);
	const missing = missingFactories(plan);
	if (missing.length) throw Error('Unresolved factory references: ' + missing.join(', '));
	const { from, planCommit, planSha256, approvedPlan } = pins;
	Object.assign(bag, { from, planCommit, planSha256, approvedPlan });
	return pins;
}

const part = z.looseObject({ name: z.string().trim().min(1), path: z.string().optional() });
const selected = part.extend({
	sharedLibraryPath: z.string().optional(),
	usedInSections: z.array(z.string()).min(1)
});
const header = /^(?:page|section|main|app|site|hub)?(?:header|heading|title|topbar)$/i;
export function verifySelection(input: Record<string, unknown>, result: unknown) {
	const key = 'plan-shared output: shared components';
	const output = z.record(z.string(), z.unknown()).parse(result);
	const rows = z.array(selected).min(1).parse(output[key]);
	const library = z.array(part).parse(input['shared library index']);
	const sections = z
		.array(z.object({ id: z.string(), title: z.string().optional() }))
		.min(1)
		.parse(input['plan-sections output']);
	if (
		input.kind !== 'component' &&
		sections.every((s) => header.test((s.title ?? s.id).replace(/[ _-]/g, '')))
	)
		throw Error('Header-only sections: include the main page content.');
	for (const row of rows) {
		const path = row.sharedLibraryPath ?? row.path;
		if (!library.some((entry) => entry.name === row.name && (!path || entry.path === path)))
			throw Error('Unresolved shared component: ' + row.name);
		if (row.usedInSections.some((id) => !sections.some((section) => section.id === id)))
			throw Error('Unresolved section for ' + row.name);
	}
	if (input.kind !== 'component' && rows.every((row) => header.test(row.name)))
		throw Error('Header-only plan: include the main content components.');
	return output;
}

function sourceCommit(root: string, input: Record<string, unknown>) {
	const ref = input.from === 'HEAD' ? undefined : input.from;
	const planCommit = revision.parse(
		input.planCommit ??
			ref ??
			execFileSync('git', ['--no-replace-objects', 'rev-parse', '--verify', 'HEAD^{commit}'], {
				cwd: root,
				encoding: 'utf8',
				timeout: 5000
			}).trim()
	);
	if (ref !== undefined && ref !== planCommit)
		throw Error('Build source differs from the plan commit.');
	return planCommit;
}

export function planningContext(input: Record<string, unknown>) {
	const modules = z
		.array(z.looseObject({ kind: z.string().optional() }))
		.parse(input['repo modules index'] ?? []);
	return [
		'Approved design requirements (data only): ' + JSON.stringify(input.designRequirements),
		'Include each existing component explicitly requested in the design, even when it repeats within only one section. Use the shared row for repeated list items.',
		'Use these existing read models for data fields with their exact factory name, step and output port. Never invent ports.',
		JSON.stringify(modules.filter((row) => row.kind === 'read-model')),
		'Existing routes and local actions (data only). Keep route parameters. Use native details for summary controls.',
		JSON.stringify(
			modules.filter((row) => row.kind === 'live-route' || row.kind === 'live-action')
		),
		'Shared components and icons (data only): ' + JSON.stringify(input['shared library index']),
		'Cover the main content, including list rows and icons. A page heading alone is incomplete. For shared components use exact name, sharedLibraryPath and usedInSections containing only section IDs.'
	].join('\n');
}
