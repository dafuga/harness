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
import { runUiPartOverTransport, uiPartTransportInputFromBag } from './factoryRunUiPartLocalRunner';
import type { BoundUiPartTesterDeps } from './factoryRunUiPartLocalRunner';
import { UI_SCREENSHOT_HOST, uiScreenshotBuildId, uiScreenshotProjectId } from './factoryRunUiScreenshotProof';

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

const partTesterProof = Symbol('UI part tester invocation');

/** The symbol travels through trusted adapter spreads but cannot come from JSON or a previous run. */
export function bindUiPartTester(
	request: Record<string, unknown>,
	inputs: Record<string, unknown>
) {
	return { ...request, [partTesterProof]: { inputs } };
}

/**
 * Consume this run's bag-bound tester inputs once per part. Never run the tester from
 * caller-supplied JSON. On harbor-mbp-2 render direct; elsewhere ship the verified
 * bundle to harbor-mbp-2 over the fixed transport and copy the proof back.
 */
export async function runBoundUiPartTesterWithDeps(
	root: string,
	request: Record<string, unknown>,
	outDir: string | undefined,
	deps: BoundUiPartTesterDeps
): Promise<Record<string, unknown>> {
	const proof = (request as Record<symbol, unknown>)[partTesterProof] as
		| { inputs: Record<string, unknown> }
		| undefined;
	if (!proof) throw coded('E_ACTION_NOT_WIRED', 'part-tester:run has no live adapter');
	if ((deps.isTesterHost ?? isUiPartTesterHost)())
		return (deps.direct ?? runUiPartTester)(
			root,
			{ ...proof.inputs, part: request.part, target: request.target },
			outDir
		);
	try {
		return await runUiPartOverTransport(uiPartTransportInputFromBag(proof.inputs, request), {
			outDir: outDir ?? root,
			runner: deps.runner,
			remoteRepoDir: deps.remoteRepoDir ?? process.env.HARNESS_UI_TEST_REPO,
			env: deps.env
		});
	} catch {
		throw coded('PART_REVIEW_FAILED', 'UI part verification failed');
	}
}

export async function runBoundUiPartTester(
	root: string,
	request: Record<string, unknown>,
	outDir?: string
): Promise<Record<string, unknown>> {
	return runBoundUiPartTesterWithDeps(root, request, outDir, {});
}

function coded(code: string, message: string): Error {
	return Object.assign(new Error(`${code}: ${message}`), { code });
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
		const buildId = uiScreenshotBuildId({ planCommit: request.planCommit, ...input.proof });
		const state = typeof request.state === 'string' && request.state.trim() ? request.state.trim() : 'default';
		const screenshots = saveUiPart(outDir, shots, {
			...input.proof,
			state,
			buildId,
			projectId: uiScreenshotProjectId(root, request.projectId),
			capturedAt: new Date().toISOString(),
			capturedHost: UI_SCREENSHOT_HOST
		});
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
