import { afterEach, expect, test, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { factoryRepos, git } from './support/factories/factoryDesignRepo';
import { fakeBrowser } from './support/factories/uiBuildEye';
import {
	build,
	dynamic,
	facts,
	fields,
	assertFeedback,
	path,
	ref,
	valid
} from './support/factories/uiBuildRepair';

const { grants, launch } = vi.hoisted(() => ({ grants: [] as unknown[], launch: vi.fn() }));
vi.mock('../src/commands/development-tooling/factory-command/factoryUiNavigationContracts', () => ({
	navigationContracts: grants
}));
vi.mock('node:os', async (original) => ({
	...(await original<object>()),
	hostname: () => 'harbor-mbp-2.local'
}));
vi.mock('../src/services/planning-collaboration/design-canvas-service/loadChromium', () => ({
	loadChromium: async () => ({ launch })
}));

const repos = factoryRepos();
const initial = process.cwd();
const exitCode = process.exitCode;
const code = 'code-part';
const modules = 'run-module-unit-tests';
const review = 'test-part-and-eye-review';
const navigation = { stage: 'navigation', path, reason: 'dynamic link value' };
const pinned = { stage: 'fields', reason: 'invalid pinned fields' };

afterEach(() => {
	process.chdir(initial);
	process.exitCode = exitCode;
	grants.length = 0;
	vi.unstubAllEnvs();
	vi.unstubAllGlobals();
	repos.cleanup();
});

async function run(candidates: string[], failure = '') {
	launch.mockReset().mockImplementation(fakeBrowser);
	if (failure === 'browser')
		launch
			.mockImplementationOnce(fakeBrowser)
			.mockRejectedValueOnce(new Error('Unapproved component navigation (dynamic link value).'));
	const root = repos.make('ui-repair-');
	const result = await build(root, grants, candidates, failure);
	const { receipt, prompts } = result;
	const saved = JSON.parse(
		readFileSync('.cache/harness/factory-builds/live/testitem/receipt.json', 'utf8')
	);
	expect(saved).toEqual(receipt);
	expect(result.cli.status).toBe(receipt.status);
	expect(result.cli.stoppedAt).toBe(receipt.stoppedAt);
	expect(result.cli.steps).toEqual(receipt.steps);
	const tip = git(root, 'rev-parse', ref);
	expect(git(root, '--git-dir=origin.git', 'rev-parse', ref)).toBe(tip);
	if (receipt.status === 'failed') {
		expect(process.exitCode).toBe(1);
		expect(git(root, 'rev-parse', tip + '^')).toBe(result.planCommit);
		expect(git(root, 'diff', '--name-only', result.planCommit, tip)).toBe('build.json');
	}
	expect(prompts.join('')).not.toMatch(/PRIVATE_FALLBACK|FORGED|PRIVATE_TYPE_SOURCE/);
	return { ...result, root, tip };
}

test('one navigation repair repeats the gates and publishes only the replacement', async () => {
	const { receipt, prompts, root, tip, calls, planCommit } = await run([dynamic, valid]);
	expect(receipt.status).toBe('passed');
	expect(receipt).not.toHaveProperty('stoppedAt');
	expect(process.exitCode ?? 0).toBe(0);
	assertFeedback(prompts, navigation);
	expect(calls).toEqual(['files', 'files', 'part-review-result', 'test-factory-result']);
	expect(receipt).toMatchObject({ modelCalls: 4, costUsd: 0, paidCalls: 0 });
	const steps = receipt.steps.filter((s) => [code, modules, review].includes(s.stepId));
	const passed = { status: 'passed', costUsd: 0, attempts: 1 };
	expect(steps).toMatchObject([
		{ ...passed, stepId: code, candidateAttempt: 1, modelCalls: 1 },
		{ ...passed, stepId: modules, candidateAttempt: 1, modelCalls: 0 },
		{
			stepId: review,
			status: 'failed',
			errorCode: 'PART_REVIEW_FAILED',
			candidateAttempt: 1,
			repairFeedback: navigation,
			repaired: true,
			modelCalls: 0,
			costUsd: 0
		},
		{ ...passed, stepId: code, candidateAttempt: 2, modelCalls: 1 },
		{ ...passed, stepId: modules, candidateAttempt: 2, modelCalls: 0 },
		{ ...passed, stepId: review, candidateAttempt: 2, modelCalls: 1 }
	]);
	const checked = receipt.actions.filter((a) => a.action === 'module-tests:invoke');
	expect(checked.map((a) => JSON.parse(String(a.request.part)).files[0].content)).toEqual([
		dynamic,
		valid
	]);
	expect(launch).toHaveBeenCalledTimes(2);
	expect(git(root, 'rev-parse', tip + '~~~')).toBe(planCommit);
	expect(git(root, '--git-dir=origin.git', 'show', tip + ':' + path)).toBe(valid);
	expect(JSON.parse(git(root, 'show', tip + ':build.json')).status).toBe('completed');
}, 30000);

test('a failed replacement eye review leaves the original failure unrepaired', async () => {
	const { receipt, calls } = await run([dynamic, valid, valid], 'eye');
	expect(calls).toEqual(['files', 'files', 'part-review-result']);
	expect(receipt).toMatchObject({ status: 'failed', stoppedAt: review, modelCalls: 3 });
	const failed = receipt.steps.filter((s) => s.status === 'failed');
	expect(failed).toMatchObject([
		{ candidateAttempt: 1, repairFeedback: navigation },
		{ candidateAttempt: 2, errorCode: 'PART_REVIEW_FAILED' }
	]);
	expect(failed[0]).not.toHaveProperty('repaired', true);
	expect(failed[1]).not.toHaveProperty('repairFeedback');
}, 15000);

const missing = valid.replace('data-part="cart"', '');
const moduleRefusal = (reason: string) => ({ stage: 'module', reason });
const wrong = valid.replace('data-part="cart"', 'data-part="Badge"');
const invalid = valid.replace('data-part="cart"', 'data-part="PRIVATE_BAD"');
const duplicate = valid + '<p data-part="cart">Duplicate</p>';
const compile = valid + '<p>PRIVATE_BAD</section>';
const other = { ...navigation, reason: 'unknown destination' };

test.each([
	[fields, pinned],
	[compile, moduleRefusal('COMPILE_FAILED')]
] as const)(
	'a pre-render refusal can recover and finish %#',
	async (first, feedback) => {
		const { receipt, prompts } = await run([first, valid]);
		expect(receipt.status).toBe('passed');
		expect(receipt).not.toHaveProperty('stoppedAt');
		assertFeedback(prompts, feedback);
		expect(receipt.steps.filter((s) => s.status === 'failed')).toMatchObject([
			{ repairFeedback: feedback, repaired: true }
		]);
		expect(launch).toHaveBeenCalledTimes(2);
	},
	30000
);

test.each([
	[dynamic, navigation, valid.replace('/?page=orders', '/PRIVATE_BAD'), other],
	[fields, pinned, dynamic, navigation],
	[compile, moduleRefusal('COMPILE_FAILED'), fields, pinned],
	[wrong, moduleRefusal('WRONG_PLACEMENT'), missing, moduleRefusal('MISSING_MARKER')],
	[missing, moduleRefusal('MISSING_MARKER'), invalid, moduleRefusal('INVALID_MARKER')],
	[invalid, moduleRefusal('INVALID_MARKER'), duplicate, moduleRefusal('DUPLICATE_MARKER')],
	[duplicate, moduleRefusal('DUPLICATE_MARKER'), dynamic, navigation]
] as const)(
	'two invalid candidates share one repair budget %#',
	async (first, feedback, next, terminal) => {
		const stoppedAt = terminal.stage === 'module' ? modules : review;
		const { receipt, prompts, calls } = await run([first, next, valid]);
		expect(receipt).toMatchObject({
			status: 'failed',
			stoppedAt,
			modelCalls: 2,
			paidCalls: 0,
			costUsd: 0
		});
		expect(calls).toEqual(['files', 'files']);
		assertFeedback(prompts, feedback);
		const failures = receipt.steps.filter((s) => s.status === 'failed');
		expect(failures).toMatchObject([
			{ candidateAttempt: 1, repairFeedback: feedback, modelCalls: 0 },
			{ candidateAttempt: 2, repairFeedback: terminal, modelCalls: 0 }
		]);
		expect(failures.map((s) => Reflect.get(s, 'repairFeedback'))).toEqual([feedback, terminal]);
		for (const step of failures) expect(step).not.toHaveProperty('repaired', true);
		expect(launch).not.toHaveBeenCalled();
	},
	15000
);

test('authentication failure stops before any generation', async () => {
	const { receipt, calls } = await run([valid], 'auth');
	expect(calls).toEqual(['auth']);
	expect(receipt).toMatchObject({ status: 'failed', stoppedAt: code });
	expect(receipt.steps.filter((s) => s.status === 'failed')).toMatchObject([
		{ errorCode: 'E_MODEL_AUTH' }
	]);
	expect(launch).not.toHaveBeenCalled();
}, 15000);

test.each([
	['transport', code, 'E_MODEL_EXEC', 0],
	['schema', code, 'E_MODEL_OUTPUT', 0],
	['api', review, 'PART_REVIEW_FAILED', 0],
	['browser', review, 'PART_REVIEW_FAILED', 2],
	['eye', review, 'PART_REVIEW_FAILED', 2]
] as const)(
	'no repair for %s failure',
	async (failure, stoppedAt, errorCode, renders) => {
		const candidate = failure === 'api' ? '<section data-part="cart">Cart</section>' : valid;
		const { receipt, prompts, calls } = await run([candidate, valid], failure);
		expect(receipt).toMatchObject({ status: 'failed', stoppedAt });
		expect(calls).toEqual(failure === 'eye' ? ['files', 'part-review-result'] : ['files']);
		expect(launch).toHaveBeenCalledTimes(renders);
		expect(facts(prompts[0])).not.toHaveProperty('candidate feedback');
		const failures = receipt.steps.filter((s) => s.status === 'failed');
		expect(failures).toMatchObject([{ stepId: stoppedAt, errorCode }]);
		expect(failures[0]).not.toHaveProperty('repairFeedback');
	},
	15000
);
