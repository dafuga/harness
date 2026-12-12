// @harness-uid u_kw7hf3onif
import { createHash } from 'node:crypto';
import { lstatSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import type { Page } from '@playwright/test';
import { compile } from 'svelte/compiler';
import { z } from 'zod';
import { loadChromium } from '../../../services/planning-collaboration/design-canvas-service/loadChromium';
import { mediaFacts } from '../../../utils/verification-evidence/mediaFacts';
import { assertUiTargetApis } from './factoryRunUiTargetApis';
import { isUiPartTesterHost } from './factoryRunUiPartHost';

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

// Bundle only trusted runtime exports. Candidate imports resolve in the offline browser, never on disk.
async function runtime(modules: Map<string, string>) {
	const dir = mkdtempSync(join(tmpdir(), 'ui-runtime-'));
	try {
		const resolve = createRequire(import.meta.url).resolve;
		const client = join(dirname(resolve('svelte/package.json')), 'src/index-client.js');
		const internal = ['client', 'disclose-version', 'flags/legacy'];
		const names = ['svelte', ...internal.map((name) => 'svelte/internal/' + name)];
		const entrypoints = names.map((name, i) => {
			const path = join(dir, 'lib' + i + '.js');
			writeFileSync(path, 'export * from ' + JSON.stringify(i ? resolve(name) : client));
			return path;
		});
		const chunks = { splitting: true, naming: '[name].[ext]' };
		const built = await Bun.build({ entrypoints, target: 'browser', format: 'esm', ...chunks });
		requireProof(built.success, 'Svelte runtime bundle failed');
		for (const output of built.outputs)
			modules.set(new URL(output.path, origin).pathname, await output.text());
		const imports = Object.fromEntries(names.map((name, i) => [name, '/lib' + i + '.js']));
		const complete = Object.values(imports).every((path) => modules.get(path));
		requireProof(complete, 'Missing runtime');
		return JSON.stringify({ imports });
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}

async function observe(page: Page, part: string, width: number) {
	const height = 844;
	await page.setViewportSize({ width, height });
	await page.goto(origin + '/', { waitUntil: 'load', timeout: 15000 });
	const results = await page.locator('[data-part]').evaluateAll(
		(nodes, part) =>
			nodes.map((node) => {
				if (node.getAttribute('data-part') === part)
					node.scrollIntoView({ block: 'center', behavior: 'instant' });
				const view = node.ownerDocument.defaultView!;
				const box = node.getBoundingClientRect();
				const painted = node.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });
				const inView = box.bottom > 0 && box.top < view.innerHeight;
				const visible = painted && box.width > 0 && box.height > 0 && inView;
				const label = (node as HTMLElement).innerText?.trim();
				const meaningful = Boolean(label || node.querySelector('svg,img,button,input'));
				const contained = view.document.documentElement.scrollWidth <= view.innerWidth;
				const fits = contained && box.left >= 0 && box.right <= view.innerWidth;
				return { part: node.getAttribute('data-part'), visible, meaningful, fits };
			}),
		part
	);
	const matches = results.filter((result) => result.part === part);
	const expected = { part, visible: true, meaningful: true, fits: true };
	requireProof(isDeepStrictEqual(matches, [expected]), 'Invalid rendered part');
	const bytes = await page.screenshot({ type: 'png', timeout: 10000 });
	const facts = mediaFacts(bytes, 'image/png');
	requireProof(isDeepStrictEqual(facts, { kind: 'image', width, height }), 'Invalid capture');
	return { width, height, bytes, sha256: hash(bytes) };
}

async function render(root: string, modules: Map<string, string>, part: string) {
	const browser = await (await loadChromium(root)).launch({ chromiumSandbox: true });
	try {
		const context = await browser.newContext({ offline: true, serviceWorkers: 'block' });
		try {
			const errors = new Set<string>();
			await context.route('**/*', (route) => {
				const url = new URL(route.request().url());
				const body = modules.get(url.pathname);
				if (url.origin !== origin || !body) {
					errors.add('request');
					return route.abort();
				}
				const contentType = url.pathname === '/' ? 'text/html; charset=utf-8' : 'text/javascript';
				return route.fulfill({ contentType, body });
			});
			const page = await context.newPage();
			page.on('pageerror', () => errors.add('render'));
			page.on('console', (message) => {
				if (message.type() === 'error') errors.add('console');
			});
			const shots = [];
			for (const width of [1440, 390]) shots.push(await observe(page, part, width));
			requireProof(!errors.size, 'Render or resource error');
			return shots;
		} finally {
			await context.close();
		}
	} finally {
		await browser.close();
	}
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
		const imports = await runtime(modules);
		const csp =
			"default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'";
		const html = `<!doctype html><meta http-equiv="Content-Security-Policy" content="${csp}"><link rel="icon" href="data:,"><script type="importmap">${imports}</script><body><script type="module" src="/mount.js"></script>`;
		const entry = `import {mount} from "svelte"; import App from "/${input.proof.target}"; mount(App,{target:document.body});`;
		modules.set('/', html);
		modules.set('/mount.js', entry);
		const shots = await render(root, modules, input.proof.part);
		const dir = mkdtempSync(join(outDir, 'part-'));
		const screenshots = shots.map(({ bytes, ...shot }) => {
			const path = join(dir, shot.width + '.png');
			writeFileSync(path, bytes, { flag: 'wx' });
			return { ...shot, path };
		});
		return { ok: true, passed: true, ...input.proof, screenshots };
	} catch (error) {
		if ((error as Error & { code?: string })?.code === 'PART_REVIEW_FAILED') throw error;
		throw Object.assign(new Error('UI part verification failed'), { code: 'PART_REVIEW_FAILED' });
	}
}
