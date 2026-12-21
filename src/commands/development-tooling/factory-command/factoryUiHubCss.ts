// @harness-uid u_kuqksexqa7
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { planSnapshot, resolveUiTargetFile } from './factoryRunUiTargetsTree';
import { z } from 'zod';
import { annotatedViewSchema } from './uiWiringViews';
import { pageRoot, pageSlot } from './factoryUiPageSlot';
import { hubCascade, sharedHub, styleFiles } from './factoryUiStylesheet';

const hub = 'packages/hub/src/';
const pins = z.object({
	planCommit: z.string().regex(/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/),
	planPath: z
		.string()
		.max(1024)
		.regex(/^(?:\.cache\/harness\/)?(?:[\w-][\w.-]*\/)+plan\.json$/),
	planSha256: z.string().regex(/^[a-f0-9]{64}$/),
	uiTheme: z.enum(['light', 'dark']).optional()
});
const plan = z.object({
	schemaVersion: z.literal(1),
	name: z.string().optional(),
	sections: z
		.array(
			z.object({
				id: z.string(),
				path: z.string().optional(),
				componentName: z.string().optional(),
				content: z.string().optional(),
				description: z.string().optional(),
				sharedDependencies: z.array(z.string()).default([])
			})
		)
		.max(100),
	uiWiring: z.unknown().optional(),
	shared: z
		.array(
			z.object({
				name: z.string(),
				path: z.string().optional(),
				componentName: z.string().optional()
			})
		)
		.max(100)
});
function refuse(): never {
	throw Error('Invalid pinned Hub theme');
}
function git(root: string, args: string[], input?: string) {
	return execFileSync(
		'git',
		['--git-dir=.git', '--no-replace-objects', '--literal-pathspecs', ...args],
		{
			cwd: root,
			input,
			stdio: ['pipe', 'pipe', 'pipe'],
			timeout: 5000,
			maxBuffer: 2 * 1024 * 1024,
			env: {
				PATH: process.env.PATH,
				GIT_NO_LAZY_FETCH: '1',
				GIT_ALLOW_PROTOCOL: '',
				GIT_CONFIG_NOSYSTEM: '1',
				GIT_CONFIG_GLOBAL: '/dev/null'
			}
		}
	);
}

function entries(root: string, commit: string, paths: string[]) {
	const tree = git(root, ['ls-tree', '-z', commit, '--', ...paths]).toString();
	return tree
		.split('\0')
		.filter(Boolean)
		.map((line) => {
			const entry = /^100(?:644|755) blob ([a-f0-9]+)\t(.+)$/.exec(line);
			if (!entry || !paths.includes(entry[2])) refuse();
			return { path: entry[2], id: entry[1] };
		});
}

function blobSize(line: string, id: string) {
	const header = line.split(' ');
	const size = Number(header[2]);
	if (header[0] !== id || header[1] !== 'blob' || !Number.isSafeInteger(size) || size <= 0)
		refuse();
	return size;
}

// Read immutable local blobs in one bounded batch. No checkout, filters or application code.
function blobs(root: string, commit: string, paths: string[]) {
	const rows = entries(root, commit, paths);
	if (!rows.length) refuse();
	const batch = git(root, ['cat-file', '--batch'], rows.map((r) => r.id + '\n').join(''));
	let offset = 0;
	const files = new Map<string, string>();
	for (const { path, id } of rows) {
		const end = batch.indexOf(10, offset);
		if (end < offset) refuse();
		const size = blobSize(batch.toString('ascii', offset, end), id);
		const bytes = batch.subarray(end + 1, end + 1 + size);
		const hash = createHash(id.length === 64 ? 'sha256' : 'sha1')
			.update('blob ' + size + '\0')
			.update(bytes)
			.digest('hex');
		if (hash !== id || bytes.length !== size || batch[end + 1 + size] !== 10) refuse();
		files.set(path, new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes));
		offset = end + size + 2;
	}
	if (offset !== batch.length) refuse();
	return files;
}

function verifySelection(
	root: string,
	info: z.infer<typeof pins>,
	selected: { part: string; target: string },
	approved: z.infer<typeof plan>
) {
	const rows = [...approved.sections, ...approved.shared.map((r) => ({ ...r, id: r.name }))];
	const matches = rows.filter((r) => r.id === selected.part);
	if (matches.length !== 1) refuse();
	const match = matches[0];
	const prototype =
		approved.name === 'HarnessHub' &&
		info.planPath === 'output/build-plans/prototypes/harness-hub/plan.json';
	if (!prototype && rows.some((row) => !row.path)) refuse();
	if (!match.path && prototype && match.componentName) {
		const { files } = planSnapshot(root, info);
		match.path = resolveUiTargetFile(root, files, match.componentName);
	}
	if (match.path !== selected.target) refuse();
	return (
		prototype ||
		rows.some((r) =>
			/^packages\/hub\/src\/(?:[\w-][\w.-]*\/)*[A-Za-z]\w*\.svelte$/.test(String(r.path))
		)
	);
}
function hubScope(
	root: string,
	info: z.infer<typeof pins>,
	selected: { part: string; target: string }
) {
	const { planCommit, planPath, planSha256 } = info;
	if (
		git(root, ['rev-parse', '--verify', planCommit + '^{commit}'])
			.toString()
			.trim() !== planCommit
	)
		refuse();
	const bytes = blobs(root, planCommit, [planPath]).get(planPath);
	if (!bytes || createHash('sha256').update(bytes).digest('hex') !== planSha256) refuse();
	const approved = plan.parse(JSON.parse(bytes));
	const hubTarget = verifySelection(root, info, selected, approved);
	const section = approved.sections.find((r) => r.id === selected.part);
	const page = section && pageRoot(approved.name, selected.target);
	if (!page || !section) return { page, hubTarget };
	const wiring = z
		.object({ target: z.literal(page), views: z.array(annotatedViewSchema).max(60) })
		.parse(approved.uiWiring);
	const views = wiring.views.filter((view) => view.scope === 'page');
	const design = {
		views,
		content: section.content ?? section.description,
		sharedDependencies: section.sharedDependencies
	};
	return { page, hubTarget, design };
}

/** The host strips caller theme overrides and supplies only a reviewed catalog choice. */
export function hubStyles(
	root: string,
	request: Record<string, unknown>,
	selected: { part: string; target: string }
) {
	const shared = selected.target.startsWith(sharedHub);
	if (!shared && !selected.target.startsWith(hub)) return undefined;
	try {
		const info = pins.parse(request);
		const { page, hubTarget, design } = hubScope(root, info, selected);
		if (!hubTarget) return undefined;
		const feature = shared || !!page;
		const files = blobs(root, info.planCommit, styleFiles(feature, !!page, selected.target));
		const css = hubCascade(files, feature, !!page, selected.target);
		const slot = page ? pageSlot(files, page) : undefined;
		return { css, theme: info.uiTheme ?? 'dark', shared: feature, slot, design };
	} catch {
		throw Object.assign(new Error('Cannot verify the pinned Hub styles or theme.'), {
			code: 'PART_REVIEW_FAILED'
		});
	}
}
