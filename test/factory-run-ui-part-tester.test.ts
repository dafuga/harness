import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import {
	bindUiPartTester,
	runBoundUiPartTester,
	runBoundUiPartTesterWithDeps
} from '../src/commands/development-tooling/factory-command/factoryRunUiPartTester';
import { stepFactoryCalls } from '../src/commands/development-tooling/factory-command/factoryRunCallFactory';
import { hostOutsideAdapter } from '../src/commands/development-tooling/factory-command/factoryRunAdapters';
import { executeTestPartAndEyeReview } from '../output/built-factories/UIBuildFactory/steps/test-part-and-eye-review/test-part-and-eye-review';
import { pinUiPartTestRepo, configureTestProfile } from './support/uiPartTesterRepo';
import { syntheticPng } from './support/syntheticPng';
import { createTempDirectory } from './support/temporary';

async function invoke(request: Record<string, unknown>) {
	const sibling = '../src/commands/development-tooling/factory-command/factoryRunUiPartTester.ts';
	return (await import(sibling)).runUiPartTester(root, { planCommit, ...request }, out);
}

const { launch, host } = vi.hoisted(() => ({ launch: vi.fn(), host: vi.fn() }));
vi.mock('node:os', async (original) => ({
	...(await original<object>()),
	homedir: () => join(root, 'profile'),
	hostname: host
}));
vi.mock('../src/services/planning-collaboration/design-canvas-service/loadChromium', () => ({
	loadChromium: async () => ({ launch })
}));

const target = 'packages/reports/src/Header.svelte';
const planSha256 = 'a'.repeat(64);
const section = { part: 'Header', componentName: 'Header', content: 'Show account actions' };
const header = { ...section, target, path: target, sharedDependencies: [], planSha256 };
const path = 'src/Footer.svelte';
const footer = { ...header, part: 'Footer', componentName: 'Footer', target: path, path };
const markup = '<footer data-part="Footer">Help</footer>';
const footerMarkup =
	`<script lang="ts">let {label='Help'}:{label:string}=$props();</script>` + markup;
const files = [
	{ path, content: footerMarkup },
	{ path: target, content: '<header data-part="Header">My account</header>' }
];
const digest = (text: string | Buffer) => createHash('sha256').update(text).digest('hex');
function request(
	code = JSON.stringify({ files }, null, 2),
	prepared: Array<{
		target: string;
		path: string;
		sharedDependencies: string[];
		planSha256: string;
		part: string;
		componentName: string;
		content: string;
	}> = [header, footer]
) {
	return {
		part: header.part,
		target,
		planSha256,
		'prepared-targets': prepared,
		'judge-rows': prepared.map((row) => ({ ...row, status: 'pending-review' })),
		'ui-part-code': code,
		'module-test-result': { ok: true, passed: true, codeSha256: digest(code) }
	};
}

let root: string, out: string, planCommit: string;
const seen = { part: 'Header', visible: true, meaningful: true, fits: true };
const [close, inspect, screenshot, navigate] = [vi.fn(), vi.fn(), vi.fn(), vi.fn()];
const modules = new Map<string, string>();
const build = vi.fn();
const browser = { newContext: vi.fn(), close: vi.fn() };
const origin = 'https://candidate.invalid';
const route = vi.fn();
const locator = () => ({ evaluateAll: inspect });
const page = {
	on: vi.fn(),
	off: vi.fn(),
	goto: navigate,
	locator,
	screenshot,
	setViewportSize: vi.fn(),
	evaluate: vi.fn(async (_fn: unknown, arg?: unknown) => {
		if (arg && typeof arg === 'object' && 'partName' in arg) {
			const vp = page.setViewportSize.mock.lastCall?.[0] ?? { width: 1440, height: 900 };
			return {
				isShell: Boolean((arg as { shell?: boolean }).shell),
				viewport: vp,
				rootText: 'Header',
				rootRect: { left: 0, top: 0, right: vp.width, bottom: 80, width: vp.width, height: 80 },
				firstContentTop: 0,
				h1s: [],
				headings: [],
				cards: [],
				looseIconsOrButtons: 0,
				clippedTexts: [],
				countLabels: [],
				visibleItemCount: 1,
				sectionTexts: []
			};
		}
		return [];
	})
};

beforeEach(async () => {
	vi.clearAllMocks();
	root = await createTempDirectory('factory-ui-part-');
	planCommit = pinUiPartTestRepo(root);
	out = join(root, 'run');
	mkdirSync(out);
	modules.clear();
	configureTestProfile(root);
	host.mockReturnValue('test-render-worker.local');
	vi.stubGlobal('Bun', { build });
	build.mockImplementation(async ({ entrypoints }: { entrypoints: string[] }) => ({
		success: true,
		outputs: entrypoints.map((path, i) => ({
			path: './lib' + i + '.js',
			text: async () => readFileSync(path, 'utf8')
		}))
	}));
	launch.mockResolvedValue(browser);
	browser.newContext.mockResolvedValue({ newPage: async () => page, route, close });
	navigate.mockImplementation(async (url: string) => {
		const handle = route.mock.calls[0][1];
		for (const resource of [url, origin + '/' + target, origin + '/mount.js']) {
			await handle({
				request: () => ({ url: () => resource }),
				fulfill: ({ body }: { body: string }) => modules.set(resource, body)
			});
		}
	});
	inspect.mockResolvedValue([seen]);
	screenshot.mockImplementation(() =>
		syntheticPng(
			page.setViewportSize.mock.lastCall![0].width,
			page.setViewportSize.mock.lastCall![0].height
		)
	);
});
afterEach(() => {
	vi.unstubAllGlobals();
	rmSync(root, { recursive: true, force: true });
});

const failure = { code: 'PART_REVIEW_FAILED' };

test('refuses the old unconditional pass without generated code', async () => {
	await expect(invoke({ part: 'Header', target })).rejects.toMatchObject(failure);
	expect(launch).not.toHaveBeenCalled();
});

test('binds fresh render proof to compiled target bytes and judge row', async () => {
	host.mockReturnValue('primary-dev-host.local');
	configureTestProfile(root);
	const input = request();
	const result = await invoke(input);
	expect(result).toMatchObject({
		ok: true,
		passed: true,
		part: 'Header',
		target,
		planSha256,
		codeSha256: digest(input['ui-part-code']),
		rowSha256: digest(JSON.stringify(input['judge-rows'][0]))
	});
	expect(modules.get(origin + '/' + target)).toContain('My account');
	expect(modules.get(origin + '/' + target)).not.toContain('Help');
	expect(modules.get(origin + '/mount.js')).toContain(target);
	expect(browser.newContext).toHaveBeenCalledWith(
		expect.objectContaining({ offline: true, serviceWorkers: 'block' })
	);
	const abort = vi.fn();
	const url = () => 'https://external.invalid/';
	await route.mock.calls[0][1]({ request: () => ({ url }), abort });
	expect(abort).toHaveBeenCalledOnce();
	expect(result.screenshots.map((shot: { width: number }) => shot.width)).toEqual([1440, 768, 390]);
	for (const shot of result.screenshots) {
		const folder = basename(dirname(shot.path));
		expect(folder).toMatch(/^part-[a-zA-Z0-9]{6}$/);
		const index = JSON.parse(readFileSync(join(out, folder, 'Header.json'), 'utf8'));
		expect(index).toMatchObject({
			target,
			part: 'Header',
			codeSha256: result.codeSha256,
			screenshots: result.screenshots
		});
		const png = syntheticPng(shot.width, shot.height);
		expect(shot.sha256).toBe(digest(png));
		expect(readFileSync(shot.path)).toEqual(png);
	}
	expect(close).toHaveBeenCalledOnce();
	expect(browser.close).toHaveBeenCalledOnce();
});

test('allows several planned parts in a single prepared file', async () => {
	const both = { path: target, content: files.map((file) => file.content).join('') };
	inspect.mockResolvedValue([seen, { ...seen, part: 'Footer' }]);
	const input = request(JSON.stringify({ files: [both] }), [header, { ...header, part: 'Footer' }]);
	await expect(invoke(input)).resolves.toMatchObject({ passed: true });
});

const valid = request();
const receipt = valid['module-test-result'];
const candidate = (...entries: typeof files) => request(JSON.stringify({ files: entries }));
test.each([
	{ planCommit: undefined },
	candidate({ path, content: markup }, files[1]),
	{ target: footer.path },
	{ planSha256: 'b'.repeat(64) },
	{ 'judge-rows': [] },
	{ 'judge-rows': valid['judge-rows'].slice(1) },
	{ 'judge-rows': valid['judge-rows'].map((r) => ({ ...r, content: 'Altered' })) },
	{ 'judge-rows': valid['judge-rows'].map((r) => ({ ...r, status: 'passed' })) },
	{ 'prepared-targets': [header, header] },
	{ 'prepared-targets': [] },
	{ 'module-test-result': { ...receipt, passed: false } },
	{ 'module-test-result': { ...receipt, status: 'failed' } },
	{ 'module-test-result': { ...receipt, refused: true } },
	{ 'module-test-result': { ...receipt, planSha256: 'b'.repeat(64) } },
	{ 'module-test-result': { ...receipt, parts: ['Footer'] } },
	{ 'module-test-result': { ...receipt, paths: [target] } },
	{ 'module-test-result': { ...receipt, codeSha256: 'b'.repeat(64) } },
	{ 'ui-part-code': JSON.stringify({ files }) },
	request('not JSON'),
	candidate(files[0]),
	candidate(...files, files[1]),
	candidate(...files, { path: 'src/Extra.svelte', content: 'extra' }),
	candidate(files[0], { path: target, content: '<section>' }),
	candidate(files[0], { path: target, content: '<p>no marker</p>' }),
	...['../Header.svelte', 'src/../Header.svelte', '/src/Header.svelte', 'src/Header.ts'].map(
		(path) => ({
			...request(JSON.stringify({ files: [{ ...files[1], path }] }), [
				{ ...header, path, target: path }
			]),
			target: path
		})
	)
])('rejects missing or inconsistent host input before launch %#', async (patch) => {
	await expect(invoke({ ...valid, ...patch })).rejects.toMatchObject(failure);
	expect(launch).not.toHaveBeenCalled();
});

test('refuses symlinked target ancestors and execution on the primary Mac', async () => {
	writeFileSync(
		join(root, 'profile', '.config', 'harness', 'tracker.json'),
		JSON.stringify({ node: 'primary-dev-host', role: 'hub' })
	);
	await expect(invoke(valid)).rejects.toMatchObject(failure);
	configureTestProfile(root);
	symlinkSync(out, join(root, 'packages'));
	await expect(invoke(valid)).rejects.toMatchObject(failure);
	expect(launch).not.toHaveBeenCalled();
});

test.each([
	[],
	[seen, seen],
	[{ ...seen, part: 'Footer' }],
	[{ ...seen, visible: false }],
	[{ ...seen, meaningful: false }],
	[{ ...seen, fits: false }]
])('requires both viewports to pass %#', async (...bad) => {
	inspect.mockResolvedValueOnce([seen]).mockResolvedValueOnce(bad);
	await expect(invoke(valid)).rejects.toMatchObject(failure);
	expect(close).toHaveBeenCalledOnce();
	expect(browser.close).toHaveBeenCalledOnce();
});

const fullModuleResult = (code: string) => ({
	factory: 'ModuleUnitTestFactory',
	status: 'passed',
	passed: true,
	ok: true,
	costUsd: 0,
	paidCalls: 0,
	modes: ['mock'],
	codeSha256: digest(code),
	planSha256,
	paths: [target, path],
	parts: ['Header', 'Footer']
});
function boundBag() {
	const input = request();
	return { ...input, planCommit, 'module-test-result': fullModuleResult(input['ui-part-code']) };
}

test('bound part tester runs only with verified runner proof', async () => {
	host.mockReturnValue('primary-dev-host.local');
	configureTestProfile(root);
	const bag = boundBag();
	const bound = bindUiPartTester({ part: header.part, target }, bag);
	await expect(runBoundUiPartTester(root, bound, out)).resolves.toMatchObject({
		ok: true,
		passed: true,
		part: 'Header',
		target,
		codeSha256: digest(bag['ui-part-code'])
	});
	expect(launch).toHaveBeenCalled();
});

test('bound part tester refuses direct calls without runner proof', async () => {
	const bag = boundBag();
	await expect(
		runBoundUiPartTester(root, { ...bag, part: header.part, target }, out)
	).rejects.toMatchObject({ code: 'E_ACTION_NOT_WIRED' });
	expect(launch).not.toHaveBeenCalled();
});

test('bound part tester refuses tampered module proof before launch', async () => {
	host.mockReturnValue('primary-dev-host.local');
	configureTestProfile(root);
	const bag = boundBag();
	const tampered = {
		...bag,
		'module-test-result': { ...bag['module-test-result'], codeSha256: 'b'.repeat(64) }
	};
	await expect(
		runBoundUiPartTester(root, bindUiPartTester({ part: header.part, target }, tampered), out)
	).rejects.toMatchObject(failure);
	expect(launch).not.toHaveBeenCalled();
});

test('runner binding refuses caller overrides and completes the eye review receipt', async () => {
	host.mockReturnValue('primary-dev-host.local');
	configureTestProfile(root);
	inspect.mockResolvedValue([seen, { ...seen, part: 'Footer' }]);
	const bag = boundBag();
	const cfg = {
		root,
		outDir: out,
		mock: false,
		spec: {
			name: 'UIBuildFactory',
			steps: [
				{
					id: 'run-module-unit-tests',
					callFactory: { factory: 'ModuleUnitTestFactory', modes: ['mock'], budgetUsd: 0 }
				}
			]
		}
	};
	const ctx = { bag, outsideAdapter: hostOutsideAdapter(root, out) };
	const calls = stepFactoryCalls(
		cfg as never,
		ctx as never,
		{} as never,
		(async () => {
			throw Error('unexpected child');
		}) as never
	);
	for (const extra of [
		{ 'ui-part-code': 'tampered' },
		{ 'prepared-targets': [] },
		{ planCommit: 'tampered' },
		{ 'module-test-result': { passed: true } }
	]) {
		await expect(
			calls.outsideAdapter('part-tester', 'run', { part: header.part, target, ...extra })
		).rejects.toMatchObject(failure);
	}
	expect(launch).not.toHaveBeenCalled();
	const result = await executeTestPartAndEyeReview(
		{
			'module-test-result': bag['module-test-result'],
			'ui-part-code': bag['ui-part-code'],
			'judge-rows': bag['judge-rows'],
			'validated-request': { mock: false }
		},
		{
			'part-tester': (action, req) => calls.outsideAdapter('part-tester', action, req),
			model: async () => ({
				'part-review-result': {
					ok: true,
					passed: true,
					results: (bag['judge-rows'] as { part: string; target: string }[]).map((row) => ({
						part: row.part,
						target: row.target,
						testerPassed: true,
						eyeReviewPassed: true
					})),
					eyeReview: { reviewedParts: 2 }
				}
			})
		}
	);
	expect(result['part-review-result']).toMatchObject({
		passed: true,
		results: [
			{ part: 'Header', target, testerPassed: true, eyeReviewPassed: true },
			{ part: 'Footer', target: path, testerPassed: true, eyeReviewPassed: true }
		]
	});
	expect(launch).toHaveBeenCalled();
});

test('rejects absent PNGs, failed browser tests and compile errors despite prior success', async () => {
	writeFileSync(join(out, 'previous.png'), syntheticPng(1440, 844));
	screenshot.mockResolvedValueOnce(Buffer.from('not PNG'));
	await expect(invoke(valid)).rejects.toMatchObject(failure);
	navigate.mockRejectedValueOnce(new Error('browser failure'));
	await expect(invoke(valid)).rejects.toMatchObject(failure);
	screenshot.mockResolvedValueOnce(syntheticPng(390, 844));
	await expect(invoke(valid)).rejects.toMatchObject(failure);
	rmSync(join(root, 'profile', '.cache'), { recursive: true, force: true });
	build.mockResolvedValueOnce({ success: false, outputs: [] });
	await expect(invoke(valid)).rejects.toMatchObject(failure);
	expect(browser.close).toHaveBeenCalledTimes(3);
});

test('classifies direct tester failures into finite secret-safe stages with remediation', async () => {
	const secret = 'sk-secret-direct-1234567890abcdef';
	const expectStage = async (req: Record<string, unknown>, stage: string, customOut?: string) => {
		const sibling = '../src/commands/development-tooling/factory-command/factoryRunUiPartTester.ts';
		const run = (await import(sibling)).runUiPartTester;
		const error = await run(root, { planCommit, ...req }, customOut).catch((e: Error) => e);
		expect(error).toMatchObject({ code: 'PART_REVIEW_FAILED', stage });
		expect((error as Error).message).toContain(`[stage=${stage}]`);
		expect((error as Error).message).not.toContain(secret);
	};
	await expectStage({ ...valid, 'prepared-targets': [] }, 'schema', out);
	await expectStage({ ...valid, ...request('not JSON ' + secret) }, 'bundle', out);
	await expectStage(
		{ ...valid, ...candidate(files[0], { path: target, content: `<section>${secret}` }) },
		'compile',
		out
	);
	await expectStage(
		{ ...valid, ...candidate(files[0], { path: target, content: '<p>no marker</p>' }) },
		'bundle',
		out
	);
	await expectStage({ ...valid, 'judge-rows': [] }, 'proof', out);
	await expectStage({ ...valid, target: footer.path }, 'input', out);
	await expectStage(valid, 'input', undefined);
	writeFileSync(
		join(root, 'profile', '.config', 'harness', 'tracker.json'),
		JSON.stringify({ node: 'primary-dev-host', role: 'hub' })
	);
	await expectStage(valid, 'host', out);
});

test('classifies transport failures into finite secret-safe stages without leaking raw errors', async () => {
	writeFileSync(
		join(root, 'profile', '.config', 'harness', 'tracker.json'),
		JSON.stringify({ node: 'primary-dev-host', role: 'hub' })
	);
	const secret = 'Bearer secret-transport-token-1234567890';
	const bag = boundBag();
	const runTransport = async (
		inputs: Record<string, unknown>,
		deps: Parameters<typeof runBoundUiPartTesterWithDeps>[3],
		req: Record<string, unknown> = { part: header.part, target }
	) =>
		runBoundUiPartTesterWithDeps(root, bindUiPartTester(req, inputs), out, deps).catch(
			(e: Error) => e
		);
	const stepRunner = (failOnStep: number) => {
		let count = 0;
		return vi.fn(async (_argv: string[]) => ({
			exitCode: ++count === failOnStep ? 1 : 0,
			stdout: '',
			stderr: secret
		}));
	};

	const hostEnv = await runTransport(bag, { runner: stepRunner(99), env: { META_API_KEY: secret } });
	expect(hostEnv).toMatchObject({ code: 'PART_REVIEW_FAILED', stage: 'host' });
	expect((hostEnv as Error).message).toContain('[stage=host]');
	expect((hostEnv as Error).message).not.toContain(secret);

	const mkdirErr = await runTransport(bag, { runner: stepRunner(1), env: {} });
	expect(mkdirErr).toMatchObject({ code: 'PART_REVIEW_FAILED', stage: 'host' });
	expect((mkdirErr as Error).message).toContain('step=mkdir-remote');
	expect((mkdirErr as Error).message).toContain('exit=1');
	expect((mkdirErr as Error).message).not.toContain(secret);

	const pushPlanRunner = vi.fn(async (argv: string[]) => {
		if (argv.includes('git') && argv.includes('push') && argv.includes('--no-verify')) {
			return { exitCode: 1, stdout: '', stderr: secret };
		}
		return { exitCode: 0, stdout: '', stderr: '' };
	});
	const pushPlanErr = await runTransport(bag, { runner: pushPlanRunner, env: {} });
	expect(pushPlanErr).toMatchObject({ code: 'PART_REVIEW_FAILED', stage: 'host' });
	expect((pushPlanErr as Error).message).toContain('[stage=host]');
	expect((pushPlanErr as Error).message).toContain('step=push-plan-commit');
	expect((pushPlanErr as Error).message).toContain('exit=1');
	const pushCall = pushPlanRunner.mock.calls.find(
		([argv]) => argv.includes('git') && argv.includes('push') && argv.includes('--no-verify')
	);
	expect(pushCall?.[0]).toEqual(
		expect.arrayContaining(['git', '-C', root, 'push', '--no-verify'])
	);

	const stderrRunner = vi.fn(async (_argv: string[]) => ({
		exitCode: 2,
		stdout: '',
		stderr: `host-work refused: missing TRACKER_RUN_ID (${secret})`
	}));
	const detailedErr = await runTransport(bag, { runner: stderrRunner, env: {} });
	expect(detailedErr).toMatchObject({ code: 'PART_REVIEW_FAILED', stage: 'host' });
	expect((detailedErr as Error).message).toContain('step=mkdir-remote');
	expect((detailedErr as Error).message).toContain('exit=2');
	expect((detailedErr as Error).message).toContain('host-work refused: missing TRACKER_RUN_ID');
	expect((detailedErr as Error).message).not.toContain(secret);

	const pushErr = await runTransport(bag, {
		runner: vi.fn(async (argv: string[]) => ({
			exitCode: argv[0] === 'scp' || argv.join(' ').includes('bundle') ? 1 : 0,
			stdout: '',
			stderr: secret
		})),
		env: {}
	});
	expect(pushErr).toMatchObject({ code: 'PART_REVIEW_FAILED', stage: 'bundle' });
	expect((pushErr as Error).message).toContain('[stage=bundle]');

	const remoteErr = await runTransport(bag, {
		runner: vi.fn(async (argv: string[]) => ({
			exitCode: argv.join(' ').includes('--plan-commit') ? 1 : 0,
			stdout: '',
			stderr: secret
		})),
		env: {}
	});
	expect(remoteErr).toMatchObject({ code: 'PART_REVIEW_FAILED', stage: 'remote-runner' });
	expect((remoteErr as Error).message).toContain('[stage=remote-runner]');
	expect((remoteErr as Error).message).not.toContain(secret);

	const returnedErr = await runTransport(bag, { runner: stepRunner(99), env: {} });
	expect(returnedErr).toMatchObject({ code: 'PART_REVIEW_FAILED', stage: 'proof' });
	expect((returnedErr as Error).message).toContain('[stage=proof]');

	const rawThrow = await runTransport(bag, {
		runner: vi.fn(async () => {
			throw new Error(secret);
		}),
		env: {}
	});
	expect(rawThrow).toMatchObject({ code: 'PART_REVIEW_FAILED', stage: 'host' });
	expect((rawThrow as Error).message).not.toContain(secret);

	const badSchema = await runTransport(
		{ ...bag, 'prepared-targets': ['not-an-object'] },
		{ runner: stepRunner(99), env: {} }
	);
	expect(badSchema).toMatchObject({ code: 'PART_REVIEW_FAILED', stage: 'schema' });

	const badInput = await runTransport(
		{ ...bag, planCommit: 'not-a-sha' },
		{ runner: stepRunner(99), env: {} }
	);
	expect(badInput).toMatchObject({ code: 'PART_REVIEW_FAILED', stage: 'input' });

	const badProof = await runTransport(
		{ ...bag, 'module-test-result': { ...bag['module-test-result'], codeSha256: 'b'.repeat(64) } },
		{ runner: stepRunner(99), env: {} }
	);
	expect(badProof).toMatchObject({ code: 'PART_REVIEW_FAILED', stage: 'proof' });
});

test('compiles reused catalog components imported by a generated page from planCommit', async () => {
	const { execFileSync } = await import('node:child_process');
	const sharedDir = join(root, 'packages/reports/src/components');
	mkdirSync(sharedDir, { recursive: true });
	const reusedPath = 'packages/reports/src/components/SectionHeading.svelte';
	writeFileSync(
		join(root, reusedPath),
		'<script lang="ts">let { title = "Tasks" }: { title?: string } = $props();</script><h2>{title}</h2>'
	);
	execFileSync('git', ['add', reusedPath], { cwd: root });
	execFileSync('git', ['commit', '-qm', 'add reused catalog component'], { cwd: root });
	planCommit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();

	const pagePath = 'packages/reports/src/DemoView.svelte';
	const pageRow = {
		part: 'DemoView',
		componentName: 'DemoView',
		content: 'Demo view',
		target: pagePath,
		path: pagePath,
		sharedDependencies: [reusedPath],
		planSha256
	};
	const pageSrc =
		"<script lang=\"ts\">import SectionHeading from './components/SectionHeading.svelte';</script>" +
		'<section data-part="DemoView"><SectionHeading title="Tasks" /></section>';
	const code = JSON.stringify({ files: [{ path: pagePath, content: pageSrc }] });
	inspect.mockResolvedValue([{ part: 'DemoView', visible: true, meaningful: true, fits: true }]);
	navigate.mockImplementation(async (url: string) => {
		const handle = route.mock.calls[0][1];
		for (const resource of [url, origin + '/' + pagePath, origin + '/' + reusedPath, origin + '/mount.js']) {
			await handle({
				request: () => ({ url: () => resource }),
				fulfill: ({ body }: { body: string }) => modules.set(resource, body),
				abort: () => {
					throw new Error('unexpected abort for ' + resource);
				}
			});
		}
	});
	const res = await invoke({
		...request(code, [pageRow]),
		part: 'DemoView',
		target: pagePath
	});
	expect(res).toMatchObject({ ok: true, passed: true, part: 'DemoView' });
	expect(modules.get(origin + '/' + reusedPath)).toContain('Tasks');
});

test('render failures name the state, viewport, and redacted browser error', async () => {
	const handlers: Record<string, ((arg: unknown) => void)[]> = {};
	page.on.mockImplementation((event: string, fn: (arg: unknown) => void) => {
		(handlers[event] ??= []).push(fn);
	});
	navigate.mockImplementationOnce(async (url: string) => {
		const handle = route.mock.calls[0][1];
		for (const resource of [url, origin + '/' + target, origin + '/mount.js']) {
			await handle({
				request: () => ({ url: () => resource }),
				fulfill: ({ body }: { body: string }) => modules.set(resource, body)
			});
		}
		for (const fn of handlers['pageerror'] ?? [])
			fn(new Error('TypeError: Cannot read properties of undefined (Bearer secret-token-999999)'));
	});
	const err = await invoke({ ...valid, state: 'empty' }).catch((e: Error) => e);
	expect(err).toMatchObject({ code: 'PART_REVIEW_FAILED', stage: 'render' });
	expect((err as Error).message).toContain('state="empty"');
	expect((err as Error).message).toContain('1440x900');
	expect((err as Error).message).toContain('TypeError: Cannot read properties of undefined');
	expect((err as Error).message).not.toContain('secret-token-999999');
});

test('mounts visualFixture props for components using imported prop type files', async () => {
	const { computeVisualFixtureSha256 } = await import(
		'../src/commands/development-tooling/factory-command/factoryRunUiVisualFixture'
	);
	const { uiPartMount } = await import(
		'../src/commands/development-tooling/factory-command/factoryRunUiFixtureMount'
	);
	const source =
		'<script lang="ts">import type { ShellProps } from "./Shell.types"; let { label = "" }: ShellProps = $props();</script><div>{label}</div>';
	const bound = {
		part: 'Shell',
		target: 'packages/reports/src/Shell.svelte',
		state: 'disabled',
		planSha256,
		props: { label: 'Pending' },
		designBindingSha256: '0'.repeat(64)
	};
	const visualFixture = { ...bound, visualFixtureSha256: computeVisualFixtureSha256(bound) };
	const mounted = await uiPartMount(
		{ part: 'Shell', target: bound.target, state: 'disabled', planSha256, visualFixture },
		bound.target,
		source,
		false,
		[{ name: 'label', type: 'string', optional: true }]
	);
	expect(mounted.fixture).toBe(true);
	expect(mounted.entry).toContain('Pending');

	// Brand-new component (no resolvedFields from planCommit yet) using ./Foo.types
	const newMounted = await uiPartMount(
		{ part: 'Shell', target: bound.target, state: 'empty', planSha256, visualFixture: { ...bound, state: 'empty', props: { label: '' }, visualFixtureSha256: computeVisualFixtureSha256({ ...bound, state: 'empty', props: { label: '' } }) } },
		bound.target,
		source,
		false
	);
	expect(newMounted.fixture).toBe(true);
	expect('allowEmpty' in newMounted ? newMounted.allowEmpty : false).toBe(true);

	const badBound = { ...bound, props: { undeclared: 'x' } };
	await expect(
		uiPartMount(
			{ part: 'Shell', target: bound.target, state: 'populated', planSha256, visualFixture: { ...badBound, visualFixtureSha256: computeVisualFixtureSha256(badBound) } },
			bound.target,
			source,
			false
		)
	).rejects.toMatchObject({ code: 'PART_REVIEW_FAILED' });
});
