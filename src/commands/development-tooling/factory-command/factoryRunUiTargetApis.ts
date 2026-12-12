import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { basename, dirname } from 'node:path';
import { z } from 'zod';
import { reminderFacts, sameReminderApi } from './factoryUiReminderApi';
import { apiCompatibility } from './factoryUiApiCompatibility';
import { uiInstance, instanceProps } from './factoryUiProps';
import { uiDeclaration, uiTypeFacts } from './factoryUiTypeFacts';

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

function pinnedSource(root: string, blob: string) {
	const bytes = local(root, 'cat-file', 'blob', blob);
	const id = createHash(blob.length === 64 ? 'sha256' : 'sha1')
		.update('blob ' + bytes.length + '\0')
		.update(bytes)
		.digest('hex');
	if (id !== blob) invalid();
	return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
}

function declarations(root: string, commit: string) {
	const cache = new Map<string, ReturnType<typeof uiDeclaration> | undefined>();
	return (path: string) => {
		if (!cache.has(path)) {
			if (cache.size >= 64) invalid();
			const blob = blobAt(root, commit, path);
			cache.set(path, blob ? uiDeclaration(pinnedSource(root, blob)) : undefined);
		}
		return cache.get(path);
	};
}

/** prepared must be the verified target:prepare output, never command or model input. */
function pinnedTargets(root: string, planCommit: string, prepared: unknown) {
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
		const sources = new Map<string, ReturnType<typeof uiInstance>>();
		const load = declarations(root, planCommit);
		for (const [path, componentName] of paths) {
			const blob = blobAt(root, planCommit, path);
			if (!blob) continue;
			const source = pinnedSource(root, blob);
			const file = uiInstance(source);
			sources.set(path, file);
			const reminder = reminderFacts(path, source, load);
			if (reminder) {
				facts.push({ path, componentName, blob, ...reminder });
				continue;
			}
			const props = instanceProps(file);
			facts.push({ path, componentName, blob, props, ...uiTypeFacts(path, file, props, load) });
		}
		if (JSON.stringify(facts).length > 65536) invalid();
		return { facts, sources, load };
	} catch {
		return invalid();
	}
}

export function readUiTargetApis(root: string, planCommit: string, prepared: unknown) {
	return pinnedTargets(root, planCommit, prepared).facts;
}

function waveSources(paths: Map<string, string>, code: string) {
	const candidate = new Map<string, string>();
	for (const file of files.parse(JSON.parse(code)).files) {
		if (!paths.delete(file.path) || !file.content.trim()) invalid();
		candidate.set(file.path, file.content);
	}
	if (paths.size) invalid();
	return candidate;
}

/** Return only trusted pinned API differences. Any malformed input or unverifiable
 * declaration anywhere in the wave terminates the check without repair feedback. */
export function checkUiTargetApis(
	root: string,
	planCommit: unknown,
	prepared: unknown,
	code: unknown
) {
	try {
		const paths = targets(prepared);
		if (typeof planCommit !== 'string' || typeof code !== 'string') invalid();
		const candidate = waveSources(paths, code);
		const { sources, load } = pinnedTargets(root, planCommit, prepared);
		let reason: ReturnType<typeof apiCompatibility>;
		for (const [path, file] of sources) {
			const source = candidate.get(path) ?? invalid();
			if (sameReminderApi(path, file, source)) continue;
			const issue = apiCompatibility(path, file, source, load);
			reason ??= issue;
		}
		return reason;
	} catch {
		return invalid();
	}
}

/** Recompute the pinned declarations before rendering. Never trust model-supplied API claims. */
export function assertUiTargetApis(
	root: string,
	planCommit: unknown,
	prepared: unknown,
	code: unknown
): void {
	try {
		if (checkUiTargetApis(root, planCommit, prepared, code)) invalid();
	} catch {
		throw Object.assign(new Error('Generated target does not preserve its pinned component API.'), {
			code: 'PART_REVIEW_FAILED'
		});
	}
}
