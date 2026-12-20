// @harness-uid u_kw7hf3onif
import type { FactoryOutsideAdapter } from './factoryRun.types';
import type { FactoryRunContext } from './factoryRunRunner.types';
import { createHash } from 'node:crypto';
import { lstatSync, mkdirSync } from 'node:fs';
import { basename, join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { VIEWPORT_SIZES } from './uiWiringViews';
import { compile } from 'svelte/compiler';
import { z } from 'zod';
import { assertUiTargetFields } from './factoryRunUiTargetFields';
import { matchesSlot, render } from './factoryRunUiBrowser';
import { saveUiPart } from './factoryRunUiPartCapture';
import { hubStyles } from './factoryUiHubCss';
import { uiPartMount } from './factoryRunUiFixtureMount';
import { assertUiTargetApis } from './factoryRunUiTargetApis';
import { canRunWebReview } from './factoryRunUiPartHost';
import { uiRuntime, forgetUiRuntime } from './factoryRunUiRuntime';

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
	return { files, prepared, selected, proof: { part, target, planSha256, codeSha256, rowSha256 } };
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

// Bind only tester inputs from the current run. The built step supplies just the selection.
export function bindPartTester({ bag, outsideAdapter }: FactoryRunContext): FactoryOutsideAdapter {
	return (family, action, request) => {
		if (family !== 'part-tester' || action !== 'run')
			return outsideAdapter(family, action, request);
		const pins = ['item', 'planCommit', 'planPath', 'planSha256', 'visualFixture', 'uiTheme'];
		const evidence = ['prepared-targets', 'judge-rows', 'ui-part-code', 'module-test-result'];
		const { part, target } = request;
		const bound = Object.fromEntries([...pins, ...evidence].map((key) => [key, bag[key]]));
		return outsideAdapter(family, action, { part, target, ...bound });
	};
}

function comparePage(
	design: NonNullable<NonNullable<ReturnType<typeof hubStyles>>['design']>,
	shots: Awaited<ReturnType<typeof render>>,
	selected: z.infer<typeof row>
) {
	requireProof(
		design.content === selected.content &&
			isDeepStrictEqual(design.sharedDependencies, selected.sharedDependencies),
		'Page differs from pinned plan'
	);
	requireProof(design.views.length === 3 && shots.length === 3, 'Incomplete page comparison');
	return shots.map(({ width, height, bytes, bounds }) => {
		const matches = design.views.filter((view) => VIEWPORT_SIZES[view.viewport].width === width);
		const [view] = matches;
		requireProof(
			matches.length === 1 && view.width === width && view.height >= height && bounds,
			'Missing approved viewport'
		);
		const reference = Buffer.from(
			view.imageDataUri.slice('data:image/png;base64,'.length),
			'base64'
		);
		requireProof(
			view.height * width <= 32000000 &&
				reference.readUInt32BE(16) === width &&
				reference.readUInt32BE(20) === view.height,
			'Invalid design dimensions'
		);
		requireProof(
			matchesSlot(bytes, reference, { width, height }, bounds),
			'Design mismatch at ' + width + 'px'
		);
		return { width, height, designSha256: hash(reference), captureSha256: hash(bytes) };
	});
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
		requireProof(
			await canRunWebReview(input.proof.part),
			'Web UI rendering requires a trusted worker or an admitted primary Mac fallback'
		);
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
		const shots = await render(root, modules, input.proof.part, {
			...mounted,
			pageSlot: !!styles?.slot
		});
		const screenshots = saveUiPart(outDir, shots, input.proof);
		const comparisons = styles?.design
			? comparePage(styles.design, shots, input.selected)
			: undefined;
		return {
			ok: true,
			passed: true,
			...input.proof,
			screenshots,
			...(comparisons ? { comparisons } : {})
		};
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
