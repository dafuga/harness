// @harness-uid u_yzcmlnfxsn
import { basename } from 'node:path';
import { z } from 'zod';
import { reminderFacts, sameReminderApi } from './factoryUiReminderApi';
import { reviewedProps } from './factoryUiReviewedProps';
import { uiInstance, uiProps } from './factoryUiProps';
import {
	blobAt,
	blobSource,
	invalidTargetApi as invalid,
	localGit as local,
	typeResolver
} from './factoryRunUiTargetGit';

const target = z.object({
	part: z.string().min(1),
	path: z
		.string()
		.max(512)
		.regex(/^(?:packages\/[\w-]+\/)?src\/(?:[\w-][\w.-]*\/)*[A-Za-z]\w*\.svelte$/),
	target: z.string(),
	componentName: z.string(),
	planSha256: z.string().regex(/^[a-f0-9]{64}$/),
	content: z.string(),
	sharedDependencies: z.array(z.string())
});
const rows = z.array(target).min(1).max(100);
const files = z.strictObject({
	files: z
		.array(z.strictObject({ path: z.string(), content: z.string().max(1024 * 1024) }))
		.min(1)
		.max(100)
});
function targets(prepared: unknown) {
	const list = rows.parse(prepared);
	const result = new Map<string, string>();
	const parts = new Set<string>();
	for (const row of list) {
		if (row.target !== row.path || basename(row.path, '.svelte') !== row.componentName) invalid();
		if (row.planSha256 !== list[0].planSha256 || parts.has(row.part)) invalid();
		parts.add(row.part);
		result.set(row.path, row.componentName);
	}
	return result;
}

function readFacts(root: string, planCommit: string, prepared: unknown) {
	const paths = targets(prepared);
	if (typeof planCommit !== 'string' || !/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(planCommit))
		invalid();
	const head = local(root, 'rev-parse', '--verify', planCommit + '^{commit}')
		.toString()
		.trim();
	if (head !== planCommit) invalid();
	const resolve = typeResolver(root, planCommit);
	const facts = [];
	for (const [path, componentName] of paths) {
		const blob = blobAt(root, planCommit, path);
		if (!blob) continue;
		const source = local(root, 'cat-file', 'blob', blob);
		const text = new TextDecoder('utf-8', { fatal: true }).decode(source);
		const load = (file: string) => blobSource(root, planCommit, file) ?? invalid();
		const reminder = reminderFacts(path, text, load);
		if (reminder) {
			facts.push({ path, componentName, blob, ...reminder });
			continue;
		}
		const props = uiProps(text, false, resolve, path);
		facts.push({ path, componentName, blob, props });
	}
	if (JSON.stringify(facts).length > 65536) invalid();
	return { facts, resolve };
}
/** prepared must be the verified target:prepare output, never command or model input. */
export function readUiTargetApis(root: string, planCommit: string, prepared: unknown) {
	try {
		return readFacts(root, planCommit, prepared).facts;
	} catch {
		return invalid();
	}
}

function compatible(original: ReturnType<typeof uiProps>, candidate: ReturnType<typeof uiProps>) {
	const next = new Map(candidate.map((prop) => [prop.name, prop]));
	for (const prior of original) {
		const found = next.get(prior.name);
		if (found?.type !== prior.type || found.optional !== prior.optional) return false;
		next.delete(prior.name);
	}
	return [...next.values()].every((prop) => prop.optional);
}
function checkGenerated(
	root: string,
	target: ReturnType<typeof readUiTargetApis>[number],
	source: string,
	resolve: ReturnType<typeof typeResolver>
) {
	const prior = () => uiInstance(local(root, 'cat-file', 'blob', target.blob).toString());
	if (sameReminderApi(target.path, prior, source)) return;
	const reviewed = reviewedProps(target.path, source, target.blob);
	if (reviewed && reviewed.length !== target.props.length) invalid();
	const fields = reviewed ?? uiProps(source, true, resolve, target.path);
	if (!compatible(target.props, fields)) invalid();
}
/** Recompute the pinned declarations before rendering. Never trust model-supplied API claims. */
export function assertUiTargetApis(
	root: string,
	planCommit: unknown,
	prepared: unknown,
	code: unknown
) {
	try {
		const paths = targets(prepared);
		if (typeof planCommit !== 'string' || typeof code !== 'string') invalid();
		const candidate = new Map<string, string>();
		for (const file of files.parse(JSON.parse(code)).files) {
			if (!paths.delete(file.path)) invalid();
			candidate.set(file.path, file.content);
		}
		if (paths.size) invalid();
		const { facts, resolve } = readFacts(root, planCommit, prepared);
		for (const target of facts) {
			const source = candidate.get(target.path);
			if (!source) invalid();
			checkGenerated(root, target, source, resolve);
		}
		return facts;
	} catch {
		throw Object.assign(new Error('Generated target does not preserve its pinned component API.'), {
			code: 'PART_REVIEW_FAILED'
		});
	}
}
