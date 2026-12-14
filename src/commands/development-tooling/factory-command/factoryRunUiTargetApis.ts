// @harness-uid u_yzcmlnfxsn
import { execFileSync } from 'node:child_process';
import { basename, dirname } from 'node:path';
import { z } from 'zod';
import ts from 'typescript';
import { reminderFacts, sameReminderApi } from './factoryUiReminderApi';
import { reviewedProps } from './factoryUiReviewedProps';
import { uiInstance, uiProps } from './factoryUiProps';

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
function invalid(): never {
	throw Object.assign(new Error('Cannot verify the declared target API against the pinned plan.'), {
		code: 'INVALID_BUILD_REQUEST'
	});
}

function local(root: string, ...args: string[]) {
	return execFileSync(
		'git',
		['--git-dir=.git', '--no-replace-objects', '--literal-pathspecs', ...args],
		{
			cwd: root,
			env: {
				PATH: process.env.PATH,
				GIT_NO_LAZY_FETCH: '1',
				GIT_ALLOW_PROTOCOL: '',
				GIT_CONFIG_NOSYSTEM: '1',
				GIT_CONFIG_GLOBAL: '/dev/null'
			},
			stdio: ['ignore', 'pipe', 'pipe'],
			timeout: 5000,
			maxBuffer: 1024 * 1024
		}
	);
}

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

function entry(root: string, commit: string, path: string) {
	const data = local(root, 'ls-tree', '-z', commit, '--', path).toString();
	if (!data) return undefined;
	const tab = data.indexOf('\t');
	if (data.slice(tab + 1) !== path + '\0') invalid();
	return data.slice(0, tab);
}

function blobAt(root: string, commit: string, path: string) {
	const found = entry(root, commit, path);
	if (found) {
		const blob = /^100(?:644|755) blob ([a-f0-9]+)$/.exec(found)?.[1];
		return blob ?? invalid();
	}
	// A new leaf below a symlink, file or submodule is not a new source target.
	for (let parent = dirname(path); parent !== '.'; parent = dirname(parent)) {
		const ancestor = entry(root, commit, parent);
		if (ancestor && !ancestor.startsWith('040000 tree ')) invalid();
		if (ancestor) break;
	}
	return undefined;
}

/** prepared must be the verified target:prepare output, never command or model input. */
export function readUiTargetApis(root: string, planCommit: string, prepared: unknown) {
	try {
		const paths = targets(prepared);
		if (typeof planCommit !== 'string' || !/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(planCommit))
			invalid();
		if (
			local(root, 'rev-parse', '--verify', planCommit + '^{commit}')
				.toString()
				.trim() !== planCommit
		)
			invalid();
		const facts = [];
		for (const [path, componentName] of paths) {
			const blob = blobAt(root, planCommit, path);
			if (!blob) continue;
			const source = local(root, 'cat-file', 'blob', blob);
			const text = new TextDecoder('utf-8', { fatal: true }).decode(source);
			const reminder = reminderFacts(path, text, (file) => {
				const id = blobAt(root, planCommit, file);
				if (!id) invalid();
				const data = local(root, 'cat-file', 'blob', id);
				return ts.createSourceFile(
					'types.ts',
					new TextDecoder('utf-8', { fatal: true }).decode(data),
					ts.ScriptTarget.Latest,
					true,
					ts.ScriptKind.TS
				);
			});
			if (reminder) {
				facts.push({ path, componentName, blob, ...reminder });
				continue;
			}
			const props = uiProps(text);
			facts.push({ path, componentName, blob, props });
		}
		if (JSON.stringify(facts).length > 65536) invalid();
		return facts;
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
	source: string
) {
	const prior = () => uiInstance(local(root, 'cat-file', 'blob', target.blob).toString());
	if (sameReminderApi(target.path, prior, source)) return;
	const reviewed = reviewedProps(target.path, source, target.blob);
	if (reviewed && reviewed.length !== target.props.length) invalid();
	const fields = reviewed ?? uiProps(source, true);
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
		const facts = readUiTargetApis(root, planCommit, prepared);
		for (const target of facts) {
			const source = candidate.get(target.path);
			if (!source) invalid();
			checkGenerated(root, target, source);
		}
		return facts;
	} catch {
		throw Object.assign(new Error('Generated target does not preserve its pinned component API.'), {
			code: 'PART_REVIEW_FAILED'
		});
	}
}
