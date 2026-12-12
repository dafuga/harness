import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, expect, test, vi } from 'vitest';
import { BoundedCommandAdapter } from '../src/adapters/execution-runtimes/BoundedCommandAdapter';
import { factoryRepos, git } from './support/factories/factoryDesignRepo';
import { fakeBrowser } from './support/factories/uiBuildEye';
import { build, ref, valid } from './support/factories/uiBuildRepair';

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
const review = 'test-part-and-eye-review';

afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
	process.chdir(initial);
	process.exitCode = exitCode;
	grants.length = 0;
	vi.unstubAllEnvs();
	vi.unstubAllGlobals();
	repos.cleanup();
});

function delayedReview(root: string, expire: string) {
	const events: string[] = [];
	vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance', 'Date'] });
	launch.mockReset().mockImplementation(async () => {
		// Each launch alone consumes more than a login budget, inside its own 30s limit.
		vi.advanceTimersByTime(12_500);
		const browser = fakeBrowser();
		return { ...browser, close: async () => events.push('closed') };
	});
	const run = BoundedCommandAdapter.prototype.run;
	vi.spyOn(BoundedCommandAdapter.prototype, 'run').mockImplementation(function (
		this: BoundedCommandAdapter,
		command,
		args,
		options
	) {
		if (command !== 'codex') return run.call(this, command, args, options);
		expect(process.env.PATH).toBe(join(root, 'fake-bin') + ':/usr/bin:/bin');
		const phase = args?.[0] === 'login' ? 'login' : 'eye';
		if (events.length < 2) return run.call(this, command, args, options);
		if (events.length >= 4) {
			events.push('downstream:' + phase);
			return run.call(this, command, args, options);
		}
		const limit = phase === 'login' ? 10_000 : 300_000;
		events.push(phase + ':' + options?.timeoutMs);
		// Hold only the expiring child open, even if the test worker is descheduled.
		if (expire === phase)
			writeFileSync(join(root, 'fake-bin/codex'), '#!/bin/sh\nexec /bin/sleep 2\n');
		const pending = run.call(this, command, args, options);
		// Advance the adapter's own timer before yielding to the isolated executable.
		vi.advanceTimersByTime(limit - (expire === phase ? 0 : 1));
		return pending;
	});
	return events;
}

test.each(['none', 'login', 'eye'])(
	'independent login and eye deadlines after slow renders: %s expires',
	async (expire) => {
		const root = repos.make('ui-eye-deadlines-');
		const events = delayedReview(root, expire);
		const { receipt, calls, planCommit } = await build(root, grants, [valid]);
		const expected = ['closed', 'closed', 'login:10000'];
		if (expire !== 'login') expected.push('eye:300000');
		if (expire === 'none') expected.push('downstream:login', 'downstream:eye');
		expect(events).toEqual(expected);
		const reviews = receipt.steps.filter((s) => s.stepId === review);
		expect(reviews).toHaveLength(1);
		if (expire === 'none') {
			expect(receipt.status).toBe('passed');
			expect(calls).toEqual(['files', 'part-review-result', 'test-factory-result']);
			return;
		}
		expect(receipt).toMatchObject({ status: 'failed', stoppedAt: review, paidCalls: 0 });
		expect(process.exitCode).toBe(1);
		expect(calls).toEqual(['files']);
		const tip = git(root, 'rev-parse', ref);
		expect(git(root, '--git-dir=origin.git', 'rev-parse', ref)).toBe(tip);
		expect(git(root, 'diff', '--name-only', planCommit, tip)).toBe('build.json');
		expect(reviews[0]).toMatchObject({
			attempts: 1,
			status: 'failed',
			errorCode: expire === 'login' ? 'E_MODEL_LOGIN_TIMEOUT' : 'E_MODEL_TIMEOUT'
		});
		const budget = expire === 'login' ? 10000 : 300000;
		expect(reviews[0].error).toContain('category=timeout deadlineMs=' + budget);
	}
);
