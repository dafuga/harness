import { createHash } from 'node:crypto';
import { lstatSync } from 'node:fs';
import { basename, join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { compile } from 'svelte/compiler';
import { z } from 'zod';
import { requireUiPartTesterProof, stageError } from './factoryRunUiPartTesterErrors';
import { redactUiPartTransportText } from './factoryRunUiPartTransportExecute';
import type { hubStyles } from './factoryUiHubCss';
import { PAGE_SLOT_LAYOUT_CSS } from './factoryUiPageSlot';
import { companionFileIssues, companionOwnerSveltePath, cssToModuleJs } from './uiComponentCompanions';
import type { AcceptedCatalogSeed } from './uiWiringBundleMerge';

const hash = (bytes: string | Buffer) => createHash('sha256').update(bytes).digest('hex');
const text = z.string().regex(/\S/);
const identity = { part: text, target: text, path: text, componentName: text, content: text };
const digest = z.string().regex(/^[a-f0-9]{64}$/);
const rowSchema = z.strictObject({ ...identity, sharedDependencies: z.array(text), planSha256: digest });
const fileSchema = z.strictObject({ path: text, content: text });

export function parseUiPartCandidate(req: Record<string, unknown>) {
	const prepared = z.array(rowSchema).nonempty().parse(req['prepared-targets']);
	const expected = prepared.map((r) => ({ ...r, status: 'pending-review' }));
	const rows = req['judge-rows'];
	requireUiPartTesterProof(Array.isArray(rows) && isDeepStrictEqual(rows, expected), 'proof');
	const parts = new Set(prepared.map((r) => r.part));
	const selected = prepared.find((r) => r.part === req.part && r.target === req.target);
	requireUiPartTesterProof(selected && parts.size === prepared.length, 'input');
	for (const r of prepared) {
		requireUiPartTesterProof(r.target === r.path && r.planSha256 === req.planSha256, 'proof');
		requireUiPartTesterProof(basename(r.path, '.svelte') === r.componentName, 'input');
	}
	const code = text.parse(req['ui-part-code']);
	const codeSha256 = hash(code);
	const pass = z.literal(true);
	const fields = {
		ok: pass,
		passed: pass,
		codeSha256: z.literal(codeSha256),
		refused: z.literal(false).optional(),
		status: z.literal('passed').optional()
	};
	const tests = z.looseObject(fields).parse(req['module-test-result']);
	const paths = [...new Set(prepared.map((r) => r.path))];
	const scope = { paths, parts: [...parts], planSha256: selected.planSha256 };
	for (const [key, value] of Object.entries(scope))
		requireUiPartTesterProof(!(key in tests) || isDeepStrictEqual(tests[key], value), 'proof');
	const { files } = z.strictObject({ files: z.array(fileSchema) }).parse(JSON.parse(code));
	const { part, target, planSha256 } = selected;
	const rowSha256 = hash(JSON.stringify(rows[prepared.indexOf(selected)]));
	return { files, prepared, proof: { part, target, planSha256, codeSha256, rowSha256 } };
}

function checkPath(root: string, path: string) {
	const source = /^(?:packages\/[\w-]+\/)?src\/(?:[\w-][\w.-]*\/)*[A-Za-z]\w*(?:\.(?:svelte|types\.ts)|(?:\.[a-z0-9-]+)?\.css)$/i;
	requireUiPartTesterProof(source.test(path), 'bundle', `file="${path}": invalid Svelte source path`);
	let current = root;
	for (const segment of path.split('/')) {
		current = join(current, segment);
		const stats = lstatSync(current, { throwIfNoEntry: false });
		if (!stats) continue;
		const isLeaf = current === join(root, path);
		requireUiPartTesterProof(
			isLeaf ? stats.isFile() : stats.isDirectory(),
			'bundle',
			`file="${path}": repo path segment "${segment}" is not a ${isLeaf ? 'regular file' : 'directory'}`
		);
	}
}

function markers(node: unknown): string[] {
	if (!node || typeof node !== 'object') return [];
	if ('type' in node && node.type === 'Attribute' && 'name' in node && node.name === 'data-part') {
		const literal = z.object({ type: z.literal('Text'), data: text });
		return [z.object({ value: z.tuple([literal]) }).parse(node).value[0].data];
	}
	return Object.values(node).flatMap(markers);
}

function compilePart(path: string, content: string) {
	try {
		return compile(content, { filename: path, modernAst: true, css: 'injected' });
	} catch (error) {
		const reason = error instanceof Error ? redactUiPartTransportText(error.message) : 'compile error';
		throw stageError('compile', false, { text: `file="${path}": ${reason}` });
	}
}

export function compileUiPartComponents(
	root: string,
	input: ReturnType<typeof parseUiPartCandidate>,
	lockedSeeds?: ReadonlyMap<string, AcceptedCatalogSeed>
) {
	const sveltePaths = new Set(input.prepared.map((r) => r.path));
	const paths = new Set(input.prepared.map((r) => r.path));
	const seenCompanions = new Set<string>();
	const seenLocked = new Set<string>();
	const modules = new Map<string, string>();
	for (const { path, content } of input.files) {
		if (!paths.delete(path)) {
			const locked = lockedSeeds?.get(path);
			if (locked && !seenLocked.has(path)) {
				seenLocked.add(path);
				requireUiPartTesterProof(
					content === locked.content,
					'bundle',
					`file="${path}": locked building block was modified (content/sha256 mismatch with accepted source)`
				);
				checkPath(root, path);
				if (path.endsWith('.svelte')) {
					const compiled = compilePart(path, content);
					modules.set('/' + path, compiled.js.code);
				} else if (path.endsWith('.css')) {
					modules.set('/' + path, cssToModuleJs(content));
				} else if (path.endsWith('.types.ts')) {
					modules.set('/' + path, 'export {};\n');
					modules.set('/' + path.slice(0, -3), 'export {};\n');
				}
				continue;
			}
			const owner = companionOwnerSveltePath(path, sveltePaths);
			requireUiPartTesterProof(
				owner && !seenCompanions.has(path),
				'bundle',
				`file="${path}": unexpected or duplicate file not in prepared-targets or locked building blocks`
			);
			seenCompanions.add(path);
			const compIssues = companionFileIssues(path, content);
			requireUiPartTesterProof(compIssues.length === 0, 'bundle', compIssues[0] ?? `file="${path}": invalid companion file`);
			checkPath(root, path);
			if (path.endsWith('.css')) modules.set('/' + path, cssToModuleJs(content));
			else if (path.endsWith('.types.ts')) {
				modules.set('/' + path, 'export {};\n');
				modules.set('/' + path.slice(0, -3), 'export {};\n');
			}
			continue;
		}
		checkPath(root, path);
		const result = compilePart(path, content);
		const found = markers(result.ast.fragment);
		const wanted = input.prepared.filter((r) => r.path === path).map((r) => r.part);
		requireUiPartTesterProof(
			isDeepStrictEqual(found.sort(), wanted.sort()),
			'bundle',
			`file="${path}": data-part markers mismatch (expected [${wanted.join(', ')}], found [${found.join(', ')}])`
		);
		modules.set('/' + path, result.js.code);
	}
	requireUiPartTesterProof(!paths.size, 'bundle', `missing target file(s) from bundle: ${[...paths].join(', ')}`);
	return modules;
}

export function documentHtml(imports: string, styles: ReturnType<typeof hubStyles>): string {
	const csp = "default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self' data:; base-uri 'none'; form-action 'none'";
	const security = '<meta http-equiv="Content-Security-Policy" content="' + csp + '"><link rel="icon" href="data:,">';
	const runtime = '<script type="importmap">' + imports + '</script>';
	const mount = '<script type="module" src="/mount.js"></script>';
	if (!styles) return '<!doctype html>' + security + runtime + '<body>' + mount;
	const scope = styles.shared ? ' class="home-scheme"' : '';
	const page = styles.shared ? ' class="home-page hh-home"' : '';
	const css = styles.slot ? `${styles.css}\n${PAGE_SLOT_LAYOUT_CSS}` : styles.css;
	return `<!doctype html><html lang="en" data-theme="${styles.theme}"${scope}><head><meta charset="utf-8">${security}<style data-hub-theme>${css}</style>${runtime}</head><body${page}${styles.slot ? ' data-hub-page' : ''}>${styles.slot ?? ''}${mount}</body></html>`;
}
