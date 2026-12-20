import { mkdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import {
	bindUiPartTester,
	runBoundUiPartTester
} from '../src/commands/development-tooling/factory-command/factoryRunUiPartTester';
import { stepFactoryCalls } from '../src/commands/development-tooling/factory-command/factoryRunCallFactory';
import { hostOutsideAdapter } from '../src/commands/development-tooling/factory-command/factoryRunAdapters';
import { executeTestPartAndEyeReview } from '../output/built-factories/UIBuildFactory/steps/test-part-and-eye-review/test-part-and-eye-review';
import { pinUiPartTestRepo, configureTestProfile } from './support/uiPartTesterRepo';
import { syntheticPng } from './support/syntheticPng';
import { createTempDirectory } from './support/temporary';
import {
	boundBag,
	digest,
	failure,
	header,
	path,
	seen,
	target
} from './support/uiPartTesterFixture';

const { launch, host } = vi.hoisted(() => ({ launch: vi.fn(), host: vi.fn() }));
vi.mock('node:os', async (original) => ({
	...(await original<object>()),
	homedir: () => join(root, 'profile'),
	hostname: host
}));
vi.mock('../src/services/planning-collaboration/design-canvas-service/loadChromium', () => ({
	loadChromium: async () => ({ launch })
}));

let root: string, out: string, planCommit: string;
const [close, inspect, screenshot, navigate] = [vi.fn(), vi.fn(), vi.fn(), vi.fn()];
const modules = new Map<string, string>();
const build = vi.fn();
const browser = { newContext: vi.fn(), close: vi.fn() };
const origin = 'https://candidate.invalid';
const route = vi.fn();
const locator = () => ({ evaluateAll: inspect });
const page = { on: vi.fn(), goto: navigate, locator, screenshot, setViewportSize: vi.fn() };

beforeEach(async () => {
	vi.clearAllMocks();
	root = await createTempDirectory('factory-ui-part-');
	planCommit = pinUiPartTestRepo(root);
	out = join(root, 'run');
	mkdirSync(out);
	modules.clear();
	host.mockReturnValue('harbor-mbp-2.local');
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
		syntheticPng(page.setViewportSize.mock.lastCall![0].width, 844)
	);
});
afterEach(() => {
	vi.unstubAllGlobals();
	rmSync(root, { recursive: true, force: true });
});

function boundCalls(bag: ReturnType<typeof boundBag>) {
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
	return stepFactoryCalls(cfg as never, ctx as never, {} as never, async () => {
		throw Error('unexpected child');
	});
}

test('bound part tester runs only with verified runner proof', async () => {
	host.mockReturnValue('Daniels-MacBook-Pro.local');
	configureTestProfile(root);
	const bag = boundBag(planCommit);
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
	const bag = boundBag(planCommit);
	await expect(
		runBoundUiPartTester(root, { ...bag, part: header.part, target }, out)
	).rejects.toMatchObject({ code: 'E_ACTION_NOT_WIRED' });
	expect(launch).not.toHaveBeenCalled();
});

test('bound part tester refuses tampered module proof before launch', async () => {
	host.mockReturnValue('Daniels-MacBook-Pro.local');
	configureTestProfile(root);
	const bag = boundBag(planCommit);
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
	host.mockReturnValue('Daniels-MacBook-Pro.local');
	configureTestProfile(root);
	inspect.mockResolvedValue([seen, { ...seen, part: 'Footer' }]);
	const bag = boundBag(planCommit);
	const calls = boundCalls(bag);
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
