// @harness-uid u_kw7hf3onif
import { createHash } from 'node:crypto';
import { lstatSync, mkdirSync } from 'node:fs';
import { basename, join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { compile } from 'svelte/compiler';
import { z } from 'zod';
import { assertUiTargetFields } from './factoryRunUiTargetFields';
import { render } from './factoryRunUiBrowser';
import { saveUiPart } from './factoryRunUiPartCapture';
import { hubStyles } from './factoryUiHubCss';
import { uiPartMount } from './factoryRunUiFixtureMount';
import { assertUiTargetApis } from './factoryRunUiTargetApis';
import { isUiPartTesterHost } from './factoryRunUiPartHost';
import { uiRuntime, forgetUiRuntime } from './factoryRunUiRuntime';

const hash = (bytes: string | Buffer) => createHash('sha256').update(bytes).digest('hex');
const text = z.string().regex(/\S/);
const identity = { part: text, target: text, path: text, componentName: text, content: text };
const digest = z.string().regex(/^[a-f0-9]{64}$/);
const states = z
	.array(text)
	.min(1)
	.max(80)
	.refine((names) => new Set(names).size === names.length);
const row = z.strictObject({
	...identity,
	states: states.optional(),
	sharedDependencies: z.array(text),
	planSha256: digest
});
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
	return {
		files,
		prepared,
		states: selected.states,
		proof: { part, target, planSha256, codeSha256, rowSha256 }
	};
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

/** Render the exact generated target in an isolated browser before eye review. */
export async function runUiPartTester(
	root: string,
	request: Record<string, unknown>,
	outDir?: string
): Promise<Record<string, unknown>> {
	try {
		const input = candidate(request);
		const facts = assertUiTargetApis(
			root,
			request.planCommit,
			input.prepared,
			request['ui-part-code']
		);
		if (request.visualFixture !== undefined) assertUiTargetFields(facts, request['ui-part-code']);
		const modules = components(root, input);
		requireProof(isUiPartTesterHost(), 'UI rendering requires harbor-mbp-2');
		requireProof(outDir, 'Missing run directory');
		mkdirSync(outDir, { recursive: true });
		requireProof(lstatSync(outDir).isDirectory(), 'Invalid run directory');
		return await captureStates(root, request, outDir, { ...input, modules });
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

async function captureStates(
	root: string,
	request: Record<string, unknown>,
	outDir: string,
	input: ReturnType<typeof candidate> & { modules: Map<string, string> }
) {
	const { proof, modules } = input;
	const selected = input.files.find((file) => file.path === proof.target);
	requireProof(selected, 'Missing component');
	const styles = hubStyles(root, request, proof);
	const imports = await uiRuntime(outDir, modules);
	modules.set('/', documentHtml(imports, styles));
	const results = [];
	for (const state of input.states ?? [undefined]) {
		const mounted = await uiPartMount(
			{ ...request, captureState: state },
			proof.target,
			selected.content,
			!!styles?.slot
		);
		modules.set('/mount.js', mounted.entry);
		const shots = await render(root, modules, proof.part, mounted);
		const evidence = { ...proof, state: state ?? (mounted.fixture ? 'populated' : 'default') };
		results.push({ state: evidence.state, screenshots: saveUiPart(outDir, shots, evidence) });
	}
	const primary = results.find((r) => r.state === 'populated') ?? results[0];
	return { ok: true, passed: true, ...proof, screenshots: primary.screenshots, states: results };
}
