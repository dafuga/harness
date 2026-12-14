// @harness-uid u_kw7hf3onif
import { createHash } from 'node:crypto';
import { lstatSync, mkdirSync } from 'node:fs';
import { basename, join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { compile } from 'svelte/compiler';
import { z } from 'zod';
import { assertUiTargetFields } from './factoryRunUiTargetFields';
import { render, renderBatch } from './factoryRunUiBrowser';
import { saveFailedUiPartShots, saveUiPart } from './factoryRunUiPartCapture';
import { hubStyles } from './factoryUiHubCss';
import { PAGE_SLOT_LAYOUT_CSS } from './factoryUiPageSlot';
import { uiPartMount } from './factoryRunUiFixtureMount';
import { assertUiTargetApis } from './factoryRunUiTargetApis';
import {
	isUiPartTesterHost,
	localUiPartTesterHost,
	uiPartTesterHostRefusalReason
} from './factoryRunUiPartHost';
import { uiRuntime, forgetUiRuntime } from './factoryRunUiRuntime';
import { addReusedPlanModules } from './factoryRunUiReusedModules';
import { companionFileIssues, companionOwnerSveltePath, cssToModuleJs } from './uiComponentCompanions';
import { loadApprovedDesignSpecs } from './factoryRunUiDesignSpecs';
import { runUiPartOverTransport, uiPartTransportInputFromBag, type BoundUiPartTesterDeps } from './factoryRunUiPartLocalRunner';
import { redactUiPartTransportText } from './factoryRunUiPartTransportExecute';
import { UI_SCREENSHOT_HOST, uiScreenshotBuildId, uiScreenshotProjectId } from './factoryRunUiScreenshotProof';

const hash = (bytes: string | Buffer) => createHash('sha256').update(bytes).digest('hex');
const text = z.string().regex(/\S/);
const identity = { part: text, target: text, path: text, componentName: text, content: text };
const digest = z.string().regex(/^[a-f0-9]{64}$/);
const row = z.strictObject({ ...identity, sharedDependencies: z.array(text), planSha256: digest });
const file = z.strictObject({ path: text, content: text });

const STAGE_REMEDIATION = {
	input: 'invalid tester input or run directory; verify part, target, planCommit, and outDir',
	schema: 'input or bundle schema mismatch; verify prepared-targets, ui-part-code, and module-test-result',
	proof: 'proof or digest mismatch; re-run module tests and verify plan, code, row, and screenshot digests',
	bundle: 'generated Svelte bundle invalid or transfer failed; check files JSON, src paths, and data-part markers',
	compile: 'Svelte compilation failed; fix syntax or TypeScript errors in generated component code',
	host: 'host or transport gate failed; run on the configured render host or check tracker ssh, HARNESS_UI_TEST_REPO, and unset META_API_KEY',
	'remote-runner': 'remote runner failed; check remote repo checkout, pinned planCommit, and remote tester setup',
	render: 'browser render or capture failed; check Chromium availability, component mount, and viewport capture'
} as const;
export type UiPartFailureStage = keyof typeof STAGE_REMEDIATION;

const TRANSPORT_STAGE_RULES: readonly [RegExp, UiPartFailureStage][] = [
	[/^Transport step failed: run-remote$/, 'remote-runner'],
	[/^Transport step failed: push-plan-commit$/, 'host'],
	[/^Transport step failed: push-bundle$/, 'bundle'],
	[/^(?:Returned |Missing returned |Copied screenshot |Wrong (?:judge rows|code digest|plan digest|module )|Missing module test result|Module tests did not pass)/, 'proof'],
	[/^(?:Prepared row |Transport input is not an object|UI part code lacks files)/, 'schema'],
	[/^(?:UI part code |Missing UI part code|Credential-shaped code|Bundle file |Invalid Svelte path|(?:Duplicate|Unexpected|Missing) bundle file|Stage dir|Staged digest|Plan manifest drift)/, 'bundle'],
	[/^(?:Invalid |Credential-shaped |No prepared targets|Missing or ambiguous part|Wrong (?:prepared path|component)|Run directory is unsafe|Local repo root)/, 'input'],
	[/^(?:Transport |Host bypass|Delete flag|Force flag|Live runner|META_API_KEY|TRACKER_RUN_ID|Remote repo dir)/, 'host']
];

type TransportDetail = { transportStep?: string; exitCode?: number; stderr?: string };
function transportErrorDetail(error: unknown): { text?: string; meta?: TransportDetail } {
	if (!(error instanceof Error) || (error as { code?: string }).code !== 'UI_PART_TRANSPORT_FAILED') return {};
	const { transportStep, exitCode, stderr } = error as Error & TransportDetail;
	if (typeof transportStep === 'string' && typeof exitCode === 'number') {
		const snippet = typeof stderr === 'string' && stderr ? ` stderr=${stderr}` : '';
		return { text: `step=${transportStep} exit=${exitCode}${snippet}`, meta: { transportStep, exitCode, stderr } };
	}
	const reason = redactUiPartTransportText(error.message);
	return reason ? { text: reason } : {};
}
function stageError(stage: UiPartFailureStage, prefixed = false, detail?: { text?: string; meta?: TransportDetail }): Error {
	const suffix = detail?.text ? ` (${detail.text})` : '';
	const msg = `UI part verification failed [stage=${stage}]: ${STAGE_REMEDIATION[stage]}${suffix}`;
	return Object.assign(new Error(prefixed ? `PART_REVIEW_FAILED: ${msg}` : msg), { code: 'PART_REVIEW_FAILED', stage, ...detail?.meta });
}
function classifyTransportError(error: unknown): UiPartFailureStage {
	if (!(error instanceof Error) || (error as { code?: string }).code !== 'UI_PART_TRANSPORT_FAILED') return 'host';
	return TRANSPORT_STAGE_RULES.find(([pattern]) => pattern.test(error.message))?.[1] ?? 'host';
}
function normalizeDirectError(error: unknown, fallback: UiPartFailureStage, state?: string): Error {
	if (error instanceof Error && (error as { code?: string }).code === 'PART_REVIEW_FAILED') {
		if (!('stage' in error)) Object.assign(error, { stage: fallback });
		if (fallback === 'render' && state && !error.message.includes('state=')) {
			error.message = `${error.message} (state="${state}")`;
		}
		return error;
	}
	if (error instanceof z.ZodError) {
		const issue = error.issues[0];
		const detail = issue ? `${issue.path.join('.') || 'root'}: ${issue.message}` : '';
		return stageError('schema', false, detail ? { text: redactUiPartTransportText(detail) } : undefined);
	}
	if (error instanceof SyntaxError) {
		const detail = redactUiPartTransportText(error.message);
		const targetStage = fallback === 'input' || fallback === 'bundle' ? 'bundle' : fallback;
		return stageError(targetStage, false, detail ? { text: `invalid JSON: ${detail}` } : undefined);
	}
	const reason = error instanceof Error ? redactUiPartTransportText(error.message) : '';
	if (fallback === 'render') {
		const detail = [state ? `state="${state}"` : '', reason].filter(Boolean).join(', ');
		return stageError(fallback, false, detail ? { text: detail } : undefined);
	}
	return stageError(fallback, false, reason ? { text: reason } : undefined);
}
function requireProof(condition: unknown, stage: UiPartFailureStage, reason?: string): asserts condition {
	if (!condition) {
		throw stageError(stage, false, reason ? { text: redactUiPartTransportText(reason) } : undefined);
	}
}

function candidate(req: Record<string, unknown>) {
	const prepared = z.array(row).nonempty().parse(req['prepared-targets']);
	const expected = prepared.map((r) => ({ ...r, status: 'pending-review' }));
	const rows = req['judge-rows'];
	requireProof(Array.isArray(rows) && isDeepStrictEqual(rows, expected), 'proof');
	const parts = new Set(prepared.map((r) => r.part));
	const selected = prepared.find((r) => r.part === req.part && r.target === req.target);
	requireProof(selected && parts.size === prepared.length, 'input');
	for (const r of prepared) {
		requireProof(r.target === r.path && r.planSha256 === req.planSha256, 'proof');
		requireProof(basename(r.path, '.svelte') === r.componentName, 'input');
	}
	const code = text.parse(req['ui-part-code']);
	const codeSha256 = hash(code);
	const pass = z.literal(true);
	const fields = { ok: pass, passed: pass, codeSha256: z.literal(codeSha256), refused: z.literal(false).optional(), status: z.literal('passed').optional() };
	const tests = z.looseObject(fields).parse(req['module-test-result']);
	const paths = [...new Set(prepared.map((r) => r.path))];
	const scope = { paths, parts: [...parts], planSha256: selected.planSha256 };
	for (const [key, value] of Object.entries(scope))
		requireProof(!(key in tests) || isDeepStrictEqual(tests[key], value), 'proof');
	const { files } = z.strictObject({ files: z.array(file) }).parse(JSON.parse(code));
	const { part, target, planSha256 } = selected;
	const rowSha256 = hash(JSON.stringify(rows[prepared.indexOf(selected)]));
	return { files, prepared, proof: { part, target, planSha256, codeSha256, rowSha256 } };
}

function checkPath(root: string, path: string) {
	const source = /^(?:packages\/[\w-]+\/)?src\/(?:[\w-][\w.-]*\/)*[A-Za-z]\w*(?:\.(?:svelte|types\.ts)|(?:\.[a-z0-9-]+)?\.css)$/i;
	requireProof(source.test(path), 'bundle', `file="${path}": invalid Svelte source path`);
	let current = root;
	for (const segment of path.split('/')) {
		current = join(current, segment);
		const stats = lstatSync(current, { throwIfNoEntry: false });
		if (!stats) continue;
		const isLeaf = current === join(root, path);
		requireProof(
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

function components(root: string, input: ReturnType<typeof candidate>) {
	const sveltePaths = new Set(input.prepared.map((r) => r.path));
	const paths = new Set(input.prepared.map((r) => r.path));
	const seenCompanions = new Set<string>();
	const modules = new Map<string, string>();
	for (const { path, content } of input.files) {
		if (!paths.delete(path)) {
			const owner = companionOwnerSveltePath(path, sveltePaths);
			requireProof(
				owner && !seenCompanions.has(path),
				'bundle',
				`file="${path}": unexpected or duplicate file not in prepared-targets`
			);
			seenCompanions.add(path);
			const compIssues = companionFileIssues(path, content);
			requireProof(compIssues.length === 0, 'bundle', compIssues[0] ?? `file="${path}": invalid companion file`);
			checkPath(root, path);
			if (path.endsWith('.css')) {
				modules.set('/' + path, cssToModuleJs(content));
			} else if (path.endsWith('.types.ts')) {
				modules.set('/' + path, 'export {};\n');
				modules.set('/' + path.slice(0, -3), 'export {};\n');
			}
			continue;
		}
		checkPath(root, path);
		const result = compilePart(path, content);
		const found = markers(result.ast.fragment);
		const wanted = input.prepared.filter((r) => r.path === path).map((r) => r.part);
		requireProof(
			isDeepStrictEqual(found.sort(), wanted.sort()),
			'bundle',
			`file="${path}": data-part markers mismatch (expected [${wanted.join(', ')}], found [${found.join(', ')}])`
		);
		modules.set('/' + path, result.js.code);
	}
	requireProof(
		!paths.size,
		'bundle',
		`missing target file(s) from bundle: ${[...paths].join(', ')}`
	);
	return modules;
}

var partTesterProof: symbol | undefined;
function getPartTesterProof(): symbol {
	return (partTesterProof ??= Symbol('UI part tester invocation'));
}
export function bindUiPartTester(req: Record<string, unknown>, inputs: Record<string, unknown>) {
	return { ...req, [getPartTesterProof()]: { inputs } };
}

/** Consume bag-bound tester inputs once per part; render direct on render host or ship via transport. */
export async function runBoundUiPartTesterWithDeps(
	root: string, request: Record<string, unknown>, outDir: string | undefined, deps: BoundUiPartTesterDeps
): Promise<Record<string, unknown>> {
	const proof = (request as Record<symbol, unknown>)[getPartTesterProof()] as { inputs: Record<string, unknown> } | undefined;
	if (!proof) throw Object.assign(new Error('E_ACTION_NOT_WIRED: part-tester:run has no live adapter'), { code: 'E_ACTION_NOT_WIRED' });
	if ((deps.isTesterHost ?? isUiPartTesterHost)())
		return (deps.direct ?? runUiPartTester)(root, { ...proof.inputs, part: request.part, target: request.target }, outDir);
	try {
		return await runUiPartOverTransport(uiPartTransportInputFromBag(proof.inputs, request), {
			outDir: outDir ?? root,
			localRepoRoot: root,
			runner: deps.runner,
			remoteRepoDir: deps.remoteRepoDir ?? process.env.HARNESS_UI_TEST_REPO,
			commandCommit: deps.commandCommit ?? (deps.env ?? process.env).HARNESS_UI_COMMAND_COMMIT,
			env: deps.env
		});
	} catch (error) {
		throw stageError(classifyTransportError(error), true, transportErrorDetail(error));
	}
}

export function runBoundUiPartTester(
	root: string,
	request: Record<string, unknown>,
	outDir?: string
) {
	return runBoundUiPartTesterWithDeps(root, request, outDir, {});
}

/** Render the exact generated target in an isolated browser before eye review. */
export async function runUiPartTester(root: string, request: Record<string, unknown>, outDir?: string): Promise<Record<string, unknown>> {
	let stage: UiPartFailureStage = 'input';
	try {
		const input = candidate(request);
		stage = 'proof';
		const facts = assertUiTargetApis(root, request.planCommit, input.prepared, request['ui-part-code']);
		assertUiTargetFields(facts, request['ui-part-code']);
		stage = 'bundle';
		const modules = components(root, input);
		addReusedPlanModules(root, request.planCommit, modules);
		stage = 'host';
		requireProof(isUiPartTesterHost(), 'host', uiPartTesterHostRefusalReason());
		stage = 'input';
		requireProof(outDir, 'input');
		mkdirSync(outDir, { recursive: true });
		requireProof(lstatSync(outDir).isDirectory(), 'input');
		const selected = input.files.find((f) => f.path === input.proof.target);
		requireProof(selected, 'bundle', `file="${input.proof.target}": target missing from bundle files`);
		stage = 'render';
		const styles = hubStyles(root, request, input.proof);
		const resolvedFields = facts.find((f) => f.path === input.proof.target)?.props;
		const imports = await uiRuntime(outDir, modules);
		modules.set('/', documentHtml(imports, styles));
		const designSpecs = loadApprovedDesignSpecs(root, request.planCommit, input.proof.part, request.planPath);
		const buildId = uiScreenshotBuildId({ planCommit: request.planCommit, ...input.proof });
		const projectId = uiScreenshotProjectId(root, request.projectId);
		const rawBatch = Array.isArray(request.stateBatch) && request.stateBatch.length
			? (request.stateBatch as Array<{ state: string; visualFixture: Record<string, unknown> }>)
			: undefined;
		if (rawBatch) {
			const stateMounts = [];
			for (const entry of rawBatch) {
				const st = typeof entry.state === 'string' && entry.state.trim() ? entry.state.trim() : 'default';
				const mounted = await uiPartMount(
					{ ...request, state: st, visualFixture: entry.visualFixture },
					input.proof.target,
					selected.content,
					!!styles?.slot,
					resolvedFields
				);
				stateMounts.push({ state: st, mounted });
			}
			const batchShots = await renderBatch(root, modules, input.proof.part, stateMounts, designSpecs);
			stage = 'proof';
			const screenshots = batchShots.flatMap(({ state: st, shots }) =>
				saveUiPart(outDir, shots, {
					...input.proof, state: st, buildId, projectId,
					capturedAt: new Date().toISOString(), capturedHost: localUiPartTesterHost() || UI_SCREENSHOT_HOST
				})
			);
			return { ok: true, passed: true, ...input.proof, screenshots };
		}
		const state = typeof request.state === 'string' && request.state.trim() ? request.state.trim() : 'default';
		const mounted = await uiPartMount(
			request,
			input.proof.target,
			selected.content,
			!!styles?.slot,
			resolvedFields
		);
		modules.set('/mount.js', mounted.entry);
		const shots = await render(root, modules, input.proof.part, mounted, state, designSpecs);
		stage = 'proof';
		const screenshots = saveUiPart(outDir, shots, {
			...input.proof, state, buildId, projectId,
			capturedAt: new Date().toISOString(), capturedHost: localUiPartTesterHost() || UI_SCREENSHOT_HOST
		});
		return { ok: true, passed: true, ...input.proof, screenshots };
	} catch (error) {
		const failedShots =
			error && typeof error === 'object'
				? (error as { failedShots?: Array<{ width: number; height: number; bytes: Buffer; sha256: string }> })
						.failedShots
				: undefined;
		const failedState =
			error && typeof error === 'object' && typeof (error as { failedState?: unknown }).failedState === 'string'
				? (error as { failedState: string }).failedState
				: undefined;
		const state =
			failedState ??
			(typeof request.state === 'string' && request.state.trim() ? request.state.trim() : 'default');
		if (outDir && failedShots?.length) {
			try {
				const partName = typeof request.part === 'string' && request.part.trim() ? request.part : 'part';
				saveFailedUiPartShots(outDir, failedShots, partName, state);
			} catch {
				/* best-effort diagnostic screenshot persistence */
			}
		}
		forgetUiRuntime(outDir);
		throw normalizeDirectError(error, stage, state === 'default' ? undefined : state);
	}
}

function documentHtml(imports: string, styles: ReturnType<typeof hubStyles>) {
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
