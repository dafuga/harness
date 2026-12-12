// @harness-uid u_kw7hf3onif
import { buildStyleGate } from './factoryUiStyleHost';
import { assertUiNavigation } from './uiBuildNavigation';
import { readUiNavigation } from './factoryRunUiNavigation';
import { buildEye, publicFields } from './uiBuildEye';
import { readUiVisualFixture, uiNewTargetContracts } from './factoryRunUiVisualFixture';
import { buildDesign } from './uiBuildDesign';
import { assertUiTargetFields } from './factoryRunUiTargetFields';
import { readUiTargetApis } from './factoryRunUiTargetApis';
import { isDeepStrictEqual } from 'node:util';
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
	return execFileSync(
		'git',
		['--git-dir=.git', '--no-replace-objects', '--literal-pathspecs', ...args],
		{
			cwd: root,
			env: {
				PATH: process.env.PATH,
				GIT_ALLOW_PROTOCOL: '',
				GIT_NO_LAZY_FETCH: '1',
				GIT_CONFIG_NOSYSTEM: '1',
				GIT_CONFIG_GLOBAL: '/dev/null'
			},
			stdio: ['ignore', 'pipe', 'pipe'],
			timeout: 5000,
			maxBuffer: 8 * 1024 * 1024
		}
	);
}

function planBytes(root: string, path: string, commit: string) {
	const resolved = git(root, 'rev-parse', '--verify', commit + '^{commit}');
	if (resolved.toString().trim() !== commit) reject('Expected a commit.');
	const entry = git(root, 'ls-tree', '-z', commit, '--', path).toString();
	const blob = /^100(?:644|755) blob ([a-f0-9]+)\t/.exec(entry)?.[1];
	if (!blob || entry.slice(entry.indexOf('\t') + 1) !== path + '\0') reject('Missing plan blob.');
	const bytes = git(root, 'cat-file', 'blob', blob);
	const id = createHash(blob.length === 64 ? 'sha256' : 'sha1')
		.update('blob ' + bytes.length + '\0')
		.update(bytes)
		.digest('hex');
	if (id !== blob) reject('Invalid committed blob identity.');
	return bytes;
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

function reference(root: string, binding: ReturnType<typeof bind>, pin: unknown) {
	const { planPath, planCommit, item, planSha256, buildName: name } = binding;
	const sheetPath = planPath.slice(0, -'plan.json'.length) + 'parts-sheet.png';
	try {
		const bytes = planBytes(root, sheetPath, planCommit);
		return buildDesign(root, { item, name, planCommit, planSha256 }, bytes, pin);
	} catch {
		return reject('Invalid design binding or committed parts sheet.');
	}
}

function visualFixture(
	root: string,
	binding: ReturnType<typeof bind>,
	request: Record<string, unknown>
) {
	const { visualFixtureSha256, designBindingSha256 } = request;
	if (visualFixtureSha256 === undefined) return undefined;
	if (typeof visualFixtureSha256 !== 'string' || typeof designBindingSha256 !== 'string')
		reject('A visual fixture needs the approved design and fixture digests.');
	return readUiVisualFixture(root, { ...binding, designBindingSha256 }, visualFixtureSha256);
}

const evidenceKeys = [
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
];

/** Only completed steps can provide host evidence. Never take it from arbitrary CLI inputs. */
export function uiBuildHost(root: string, outDir: string, request: Record<string, unknown>) {
	const binding = bind(root, request);
	const design = reference(root, binding, request.designBindingSha256);
	const host = hostOutsideAdapter(root, outDir);
	const evidence: Record<string, unknown> = {};
	const styles = buildStyleGate(root, binding.planCommit, evidence);
	const fixture = visualFixture(root, binding, request);
	const eye = buildEye(outDir, design, fixture, evidence);
	const outsideAdapter: FactoryOutsideAdapter = async (family, action, req) => {
		const enriched = { ...styles.fields(publicFields(req)), ...binding, ...evidence };
		if (family !== 'part-tester' || action !== 'run') return host(family, action, enriched);
		const apis = readUiTargetApis(root, binding.planCommit, evidence['prepared-targets']);
		const additions = uiNewTargetContracts(fixture, evidence['prepared-targets']);
		assertUiTargetFields([...apis, ...additions], evidence['ui-part-code']);
		const navigation = readUiNavigation(root, binding.planCommit, apis);
		assertUiNavigation(navigation, evidence['ui-part-code']);
		const reply = await host(family, action, { ...enriched, ...eye.testerFields });
		eye.record(req, reply);
		return reply;
	};
	return {
		inputs: {
			...styles.fields(publicFields(request)),
			...binding,
			parts: binding.approvedPlan.parts,
			from: binding.planCommit
		},
		outsideAdapter,
		uiEyeFacts: eye.uiEyeFacts,
		uiBuildStyleSource: styles.source,
		uiCodeFacts(facts: Record<string, unknown>) {
			const trusted: Record<string, unknown> = {};
			for (const key of ['wave-work', 'prepared-targets', 'judge-rows']) {
				if (!Object.hasOwn(evidence, key) || !isDeepStrictEqual(evidence[key], facts[key]))
					reject('Missing or inconsistent code inputs.');
				trusted[key] = evidence[key];
			}
			const apis = readUiTargetApis(root, binding.planCommit, trusted['prepared-targets']);
			const navigation = readUiNavigation(root, binding.planCommit, apis);
			const additions = uiNewTargetContracts(fixture, trusted['prepared-targets']);
			if (additions.length) trusted['new target contracts'] = additions;
			return { ...trusted, 'approved design': design, 'target APIs': apis, navigation };
		},
		onStepOutput(_step: string, outputs: Record<string, unknown>) {
			for (const key of evidenceKeys) if (Object.hasOwn(outputs, key)) evidence[key] = outputs[key];
		}
	};
}
