// @harness-uid u_kw7hf3onif
import { createHash } from 'node:crypto';
import { lstatSync, mkdirSync } from 'node:fs';
import { basename, join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { compile } from 'svelte/compiler';
import { z } from 'zod';
import { loadChromium } from '../../../services/planning-collaboration/design-canvas-service/loadChromium';
import { captureUiPart, saveUiPart } from './factoryRunUiPartCapture';
import { hubStyles } from './factoryUiHubCss';
import { uiPartMount } from './factoryRunUiFixtureMount';
import { assertUiTargetApis } from './factoryRunUiTargetApis';
import { isUiPartTesterHost } from './factoryRunUiPartHost';
import { uiStage, withUiResource } from './factoryRunUiStage';
import { uiRuntime, forgetUiRuntime } from './factoryRunUiRuntime';

const origin = 'https://candidate.invalid';
const hash = (bytes: string | Buffer) => createHash('sha256').update(bytes).digest('hex');
const text = z.string().regex(/\S/);
const identity = { part: text, target: text, path: text, componentName: text, content: text };
const digest = z.string().regex(/^[a-f0-9]{64}$/);
const row = z.strictObject({ ...identity, sharedDependencies: z.array(text), planSha256: digest });
const file = z.strictObject({ path: text, content: text });

function requireProof(condition: unknown, reason: string): asserts condition {
	if (!condition) throw Object.assign(new Error(reason), { code: 'PART_REVIEW_FAILED' });
}

function candidate(req: Record<string, unknown>) {
	const prepared = z.array(row).nonempty().parse(req['prepared-targets']);
	const expected = prepared.map((r) => ({ ...r, status: 'pending-review' }));
	const rows = req['judge-rows'];
	requireProof(Array.isArray(rows) && isDeepStrictEqual(rows, expected), 'Wrong judge rows');
	const parts = new Set(prepared.map((r) => r.part));
	const selected = prepared.find((r) => r.part === req.part && r.target === req.target);
	requireProof(selected && parts.size === prepared.length, 'Missing or ambiguous part');
	for (const r of prepared) {
		requireProof(r.target === r.path && r.planSha256 === req.planSha256, 'Wrong plan or path');
		requireProof(basename(r.path, '.svelte') === r.componentName, 'Wrong component');
	}
	const code = text.parse(req['ui-part-code']);
	const codeSha256 = hash(code);
	const pass = z.literal(true);
	const status = z.literal('passed').optional(),
		refused = z.literal(false).optional();
	const fields = { ok: pass, passed: pass, codeSha256: z.literal(codeSha256), refused, status };
	const tests = z.looseObject(fields).parse(req['module-test-result']);
	const paths = [...new Set(prepared.map((r) => r.path))];
	const scope = { paths, parts: [...parts], planSha256: selected.planSha256 };
	for (const [key, value] of Object.entries(scope))
		requireProof(!(key in tests) || isDeepStrictEqual(tests[key], value), 'Wrong module ' + key);
	const { files } = z.strictObject({ files: z.array(file) }).parse(JSON.parse(code));
	const { part, target, planSha256 } = selected;
	const rowSha256 = hash(JSON.stringify(rows[prepared.indexOf(selected)]));
	return { files, prepared, proof: { part, target, planSha256, codeSha256, rowSha256 } };
}

function checkPath(root: string, path: string) {
	const source = /^(?:packages\/[\w-]+\/)?src\/(?:[\w-][\w.-]*\/)*[A-Za-z]\w*\.svelte$/;
	requireProof(source.test(path), 'Invalid Svelte path');
	let current = root;
	for (const segment of path.split('/')) {
		current = join(current, segment);
		const stats = lstatSync(current, { throwIfNoEntry: false });
		if (!stats) continue;
		const valid = current === join(root, path) ? stats.isFile() : stats.isDirectory();
		requireProof(valid, 'Unsafe target');
	}
}

function markers(node: unknown): string[] {
	if (!node || typeof node !== 'object') return [];
	if ('type' in node && node.type === 'Attribute' && 'name' in node && node.name === 'data-part') {
		const literal = z.object({ type: z.literal('Text'), data: text });
		const attr = z.object({ value: z.tuple([literal]) }).parse(node);
		return [attr.value[0].data];
	}
	return Object.values(node).flatMap(markers);
}

function components(root: string, input: ReturnType<typeof candidate>) {
	const paths = new Set(input.prepared.map((r) => r.path));
	const modules = new Map<string, string>();
	for (const { path, content } of input.files) {
		requireProof(paths.delete(path), 'Unexpected or duplicate Svelte file');
		checkPath(root, path);
		const result = compile(content, { filename: path, modernAst: true, css: 'injected' });
		const found = markers(result.ast.fragment);
		const wanted = input.prepared.filter((r) => r.path === path).map((r) => r.part);
		requireProof(isDeepStrictEqual(found.sort(), wanted.sort()), 'Wrong part markers');
		modules.set('/' + path, result.js.code);
	}
	requireProof(!paths.size, 'Missing generated file');
	return modules;
}

async function render(
	root: string,
	modules: Map<string, string>,
	part: string,
	{ fixture, mount }: Awaited<ReturnType<typeof uiPartMount>>
) {
	const chromium = await uiStage('browser-load', () => loadChromium(root));
	return withUiResource(
		'browser',
		() => chromium.launch({ chromiumSandbox: true }),
		(browser) =>
			withUiResource(
				'context',
				() => browser.newContext({ offline: true, serviceWorkers: 'block' }),
				async (context) => {
					const errors = new Set<string>();
					await uiStage('route-install', () =>
						context.route('**/*', (route) => {
							const url = new URL(route.request().url());
							const body = modules.get(url.pathname);
							if (url.origin !== origin || !body) {
								errors.add('request');
								return route.abort();
							}
							const contentType =
								url.pathname === '/' ? 'text/html; charset=utf-8' : 'text/javascript';
							return route.fulfill({ contentType, body });
						})
					);
					const page = await uiStage('page-open', () => context.newPage());
					page.on('pageerror', () => errors.add('render'));
					page.on('console', (message) => {
						if (message.type() === 'error') errors.add('console');
					});
					const shots = await captureUiPart(page, part, fixture, mount);
					requireProof(!errors.size, 'Render or resource error');
					return shots;
				}
			)
	);
}

/** Render the exact generated target in an isolated browser before eye review. */
export async function runUiPartTester(
	root: string,
	request: Record<string, unknown>,
	outDir?: string
): Promise<Record<string, unknown>> {
	try {
		const input = candidate(request);
		assertUiTargetApis(root, request.planCommit, input.prepared, request['ui-part-code']);
		const modules = components(root, input);
		requireProof(isUiPartTesterHost(), 'UI rendering requires harbor-mbp-2');
		requireProof(outDir, 'Missing run directory');
		mkdirSync(outDir, { recursive: true });
		requireProof(lstatSync(outDir).isDirectory(), 'Invalid run directory');
		const selected = input.files.find((file) => file.path === input.proof.target);
		requireProof(selected, 'Missing component');
		const styles = hubStyles(root, request, input.proof);
		const mounted = await uiPartMount(
			request,
			input.proof.target,
			selected.content,
			!!styles?.slot
		);
		const imports = await uiRuntime(outDir, modules);
		modules.set('/', documentHtml(imports, styles));
		modules.set('/mount.js', mounted.entry);
		const shots = await render(root, modules, input.proof.part, mounted);
		const screenshots = saveUiPart(outDir, shots, input.proof);
		return { ok: true, passed: true, ...input.proof, screenshots };
	} catch (error) {
		forgetUiRuntime(outDir);
		if ((error as Error & { code?: string })?.code === 'PART_REVIEW_FAILED') throw error;
		throw Object.assign(new Error('UI part verification failed'), { code: 'PART_REVIEW_FAILED' });
	}
}

function documentHtml(imports: string, styles: ReturnType<typeof hubStyles>) {
	const csp =
		"default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'";
	const security =
		'<meta http-equiv="Content-Security-Policy" content="' +
		csp +
		'"><link rel="icon" href="data:,">';
	const runtime = '<script type="importmap">' + imports + '</script>';
	const mount = '<script type="module" src="/mount.js"></script>';
	if (!styles) return '<!doctype html>' + security + runtime + '<body>' + mount;
	const scope = styles.shared ? ' class="home-scheme"' : '';
	const page = styles.shared ? ' class="home-page hh-home"' : '';
	return `<!doctype html><html lang="en" data-theme="${styles.theme}"${scope}><head><meta charset="utf-8">${security}<style data-hub-theme>${styles.css}</style>${runtime}</head><body${page}${styles.slot ? ' data-hub-page' : ''}>${styles.slot ?? ''}${mount}</body></html>`;
}
