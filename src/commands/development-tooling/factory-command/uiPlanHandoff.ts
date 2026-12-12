// @harness-uid u_kw7hf3onif
import { z } from 'zod';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, realpathSync } from 'node:fs';
import { basename, isAbsolute, relative, resolve } from 'node:path';
import { ExpectedCliError } from '../../../core/errors';
import type { FactoryOutsideAdapter } from './factoryRun.types';
import { hostOutsideAdapter } from './factoryRunAdapters';

function reject(reason: string): never {
	throw new ExpectedCliError('UI build needs the committed plan. ' + reason);
}

function git(root: string, ...args: string[]) {
	return execFileSync('git', ['--no-replace-objects', '--literal-pathspecs', ...args], {
		cwd: root,
		env: { ...process.env, GIT_ALLOW_PROTOCOL: '', GIT_NO_LAZY_FETCH: '1' },
		stdio: ['ignore', 'pipe', 'pipe'],
		timeout: 5000,
		maxBuffer: 8 * 1024 * 1024
	});
}

function planBytes(root: string, path: string, commit: string) {
	if (git(root, 'cat-file', '-t', commit).toString().trim() !== 'commit')
		reject('Expected a commit.');
	const entry = git(root, 'ls-tree', '-z', commit, '--', path).toString();
	const blob = /^100(?:644|755) blob ([a-f0-9]+)\t/.exec(entry)?.[1];
	if (!blob || entry.slice(entry.indexOf('\t') + 1) !== path + '\0') reject('Missing plan blob.');
	return git(root, 'cat-file', 'blob', blob);
}

function readPlan(root: string, path: string, commit: string, sha256: string) {
	const absolute = resolve(root, path);
	if (isAbsolute(path) || path.startsWith('../') || basename(path) !== 'plan.json')
		reject('Use a plan.json in this checkout.');
	try {
		const bytes = planBytes(root, path, commit);
		if (createHash('sha256').update(bytes).digest('hex') !== sha256)
			reject('planSha256 differs from the committed bytes.');
		if (
			realpathSync(absolute) !== resolve(realpathSync(root), path) ||
			!bytes.equals(readFileSync(absolute))
		)
			reject('The local plan differs from the committed file.');
		return JSON.parse(bytes.toString('utf8'));
	} catch (error) {
		if (error instanceof ExpectedCliError) throw error;
		return reject('Cannot read plan.json at planCommit.');
	}
}

const pins = z.object({
	planPath: z.string().min(1),
	planCommit: z.string().regex(/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/),
	planSha256: z.string().regex(/^[a-f0-9]{64}$/),
	item: z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/),
	name: z.string().min(1)
});
const part = z
	.string()
	.min(1)
	.refine((p) => p.trim() === p);
const persisted = z.looseObject({
	schemaVersion: z.literal(1),
	name: z.string(),
	item: z.string(),
	parts: z.array(part).min(1).max(100),
	sections: z.array(z.looseObject({ id: part })),
	shared: z.array(z.looseObject({ name: part }))
});

function verifyParts(plan: z.infer<typeof persisted>, requested: unknown) {
	const ids = [...plan.sections.map((p) => p.id), ...plan.shared.map((p) => p.name)];
	if (
		new Set(ids.map((id) => id.toLowerCase())).size !== ids.length ||
		JSON.stringify(plan.parts) !== JSON.stringify(ids)
	)
		reject('Plan parts differ from the section and shared identities.');
	if (requested !== undefined && JSON.stringify(requested) !== JSON.stringify(plan.parts))
		reject('Requested parts differ from the committed plan.');
}

function canonicalPath(root: string, file: string) {
	const planPath = relative(root, resolve(root, file));
	if (planPath !== file || !planPath.endsWith('/plan.json') || file.includes('\\'))
		reject('Supply a canonical repository-relative path to plan.json.');
	return planPath;
}

function bind(root: string, inputs: Record<string, unknown>) {
	const parsed = pins.safeParse(inputs);
	if (!parsed.success)
		reject('Supply --input planPath=... --input planCommit=... --input planSha256=... and --item.');
	const { planPath: file, planCommit, planSha256, item, name } = parsed.data;
	if (inputs.from !== 'HEAD' && inputs.from !== item && inputs.from !== planCommit)
		reject('The requested source differs from the plan item or commit.');
	const planPath = canonicalPath(root, file);
	const result = persisted.safeParse(readPlan(root, planPath, planCommit, planSha256));
	if (!result.success || result.data.name !== name || result.data.item !== item)
		reject('The target name, Tracker item or plan format does not match.');
	const plan = result.data;
	verifyParts(plan, inputs.parts);
	return { approvedPlan: plan, planCommit, planPath, planSha256, item, buildName: name };
}

/** Only completed steps can provide host evidence. Never take it from arbitrary CLI inputs. */
export function uiBuildHost(root: string, outDir: string, request: Record<string, unknown>) {
	const binding = bind(root, request);
	const host = hostOutsideAdapter(root, outDir);
	const evidence: Record<string, unknown> = {};
	const outsideAdapter: FactoryOutsideAdapter = (family, action, req) =>
		host(family, action, { ...req, ...binding, ...evidence });
	const inputs = {
		...request,
		...binding,
		parts: binding.approvedPlan.parts,
		from: binding.planCommit
	};
	return {
		inputs,
		outsideAdapter,
		onStepOutput(_step: string, outputs: Record<string, unknown>) {
			for (const key of [
				'validated-request',
				'tracker-item',
				'initial-receipt',
				'settled-plan',
				'prepared-targets',
				'judge-rows',
				'dependency-waves',
				'wave-work',
				'ui-part-code',
				'module-test-result',
				'part-review-result',
				'landed-parts',
				'test-factory-result'
			])
				if (Object.hasOwn(outputs, key)) evidence[key] = outputs[key];
		}
	};
}
