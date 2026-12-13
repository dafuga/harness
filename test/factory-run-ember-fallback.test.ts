import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { runFactory } from '../src/commands/development-tooling/factory-command/factoryRunRunner';
import { emberFallbackReason } from '../src/commands/development-tooling/factory-command/factoryRunFallback';
import { factoryRepos } from './support/factories/factoryDesignRepo';
import { writeRelayFactory } from './support/factories/factoryRunFixture';

const repos = factoryRepos();
const tempDirs: string[] = [];

it('does not rerun a deterministic UI tester failure through model fallback', () => {
	const rungHistory = [
		{
			rungIndex: 0,
			model: 'muse-ember-1.1',
			effort: 'medium',
			status: 'failed' as const,
			costUsd: 0,
			error: 'PART_REVIEW_FAILED: UI part tester returned no pass result'
		}
	];
	const error = Object.assign(new Error('UI part tester returned no pass result'), {
		code: 'PART_REVIEW_FAILED'
	});
	expect(emberFallbackReason(rungHistory, error)).toBeUndefined();
});

afterEach(() => {
	repos.cleanup();
	while (tempDirs.length) rmSync(tempDirs.pop()!, { recursive: true, force: true });
});

function reading(ts: string, weekly: number, fiveHour: number) {
	return (
		ts.slice(0, 16).replace('T', ' ') +
		' WET Gemini Models\tWeekly Limit Remaining\t' +
		weekly +
		'%\t2026-12-19T21:47:13Z Gemini Models\tFive Hour Limit Remaining\t' +
		fiveHour +
		'%\t2026-12-13T19:26:28Z'
	);
}

function freshQuotaEnv(weekly = 93, fiveHour = 95): Record<string, string> {
	const dir = mkdtempSync(join(tmpdir(), 'quota-home-'));
	tempDirs.push(dir);
	const stateDir = join(dir, 'chief-of-staff', 'state');
	mkdirSync(stateDir, { recursive: true });
	const ts = new Date(Date.now() - 60_000).toISOString();
	writeFileSync(join(stateDir, 'quota-log.txt'), reading(ts, weekly, fiveHour), 'utf8');
	return { HOME: dir };
}

function setupEmberRelay(
	root: string,
	opts?: { retries?: { maxAttempts: number; backoffMs: number }; writeBeforeModel?: boolean }
) {
	writeRelayFactory(root);
	const planPath = join(root, 'designs', 'factories', 'Relay', 'factory.json');
	const spec = JSON.parse(readFileSync(planPath, 'utf8'));
	const draft = spec.steps.find((s: { id: string }) => s.id === 'draft');
	draft.ai = { model: 'muse-ember-1.1', effort: 'medium', spendCap: { perRunUsd: 0.2 } };
	if (opts?.retries) draft.retries = opts.retries;
	if (opts?.writeBeforeModel) {
		draft.outsideActions = ['model-call:sonnet', 'fs:write-file'];
		const stepFile = join(root, 'output', 'built-factories', 'Relay', 'steps', 'draft', 'draft.ts');
		writeFileSync(
			stepFile,
			`export async function executeDraft(input: Record<string, unknown>, deps: any) {
	await deps.fs('write-file', { path: 'draft-pre.txt', content: String(input['checked-brief']) });
	await deps.fs('write-file', { path: 'draft-pre.txt', content: String(input['checked-brief']) });
	const reply = await deps.model({ prompt: 'Draft it.', facts: { brief: input['checked-brief'] } });
	return { draft: reply.draft + ' <- ' + String(input['checked-brief']) };
}\n`
		);
	}
	writeFileSync(planPath, JSON.stringify(spec, null, '\t'));
	return root;
}

type RelayRunOptions = Parameters<typeof runFactory>[1];

function runRelay(root: string, env: Record<string, string>, overrides: Partial<RelayRunOptions>) {
	return runFactory('Relay', {
		root,
		flow: 'main',
		outDir: 'out',
		inputs: { goal: 'Ship note', trackerItem: 'it-42' },
		env,
		sleep: async () => undefined,
		...overrides
	});
}

it('falls back to subscription gemini-4-hydrogen on Ember 429, preserving completed steps and receipt metadata', async () => {
	const root = setupEmberRelay(repos.make('ember-429-'));
	const env = freshQuotaEnv(93, 95);
	const calledModels: string[] = [];
	const outsideCalls: Array<{ family: string; action: string }> = [];

	const receipt = await runRelay(root, env, {
		outsideAdapter: async (family, action) => {
			outsideCalls.push({ family, action });
			return family === 'tracker' ? { content: 'it-42' } : { commit: 'abc123' };
		},
		modelCaller: async (req) => {
			calledModels.push(req.model);
			if (req.model === 'muse-ember-1.1') {
				throw Object.assign(new Error('429 rate limit'), {
					code: 'E_MUSE_RATE_LIMIT',
					status: 429
				});
			}
			expect(req.model).toBe('gemini-4-hydrogen');
			return { model: 'gemini-4-hydrogen-medium', costUsd: 0, data: { draft: 'gemini draft' } };
		}
	});

	expect(receipt.status).toBe('passed');
	expect(receipt.paidCalls).toBe(0);
	expect(receipt.costUsd).toBe(0);
	expect(calledModels).toEqual(['muse-ember-1.1', 'gemini-4-hydrogen']);
	// Completed step `brief` ran once and was preserved; `publish` ran after `draft` recovered.
	expect(outsideCalls).toEqual([
		{ family: 'tracker', action: 'read-item' },
		{ family: 'git', action: 'commit' }
	]);
	const draft = receipt.steps.find((s) => s.stepId === 'draft');
	expect(draft).toMatchObject({
		status: 'passed',
		winningModel: 'gemini-4-hydrogen-medium',
		passedRung: { model: 'gemini-4-hydrogen', effort: 'medium' },
		fallback: {
			triggered: true,
			fromModel: 'muse-ember-1.1',
			toModel: 'gemini-4-hydrogen',
			reason: 'ember-rate-limited',
			priorAttempts: 1,
			status: 'passed'
		}
	});
	expect(draft?.rungHistory).toHaveLength(2);
	expect(receipt.targetCounts).toEqual({
		'muse-ember-1.1': { attempts: 1, passed: 0, failed: 1, fallbacks: 0 },
		'gemini-4-hydrogen': { attempts: 1, passed: 1, failed: 0, fallbacks: 1 }
	});
	expect(receipt.fallbackSummary).toMatchObject({ triggered: 1, passed: 1, failed: 0, blocked: 0 });
});

it('falls back to gemini-4-hydrogen after Ember exhausts repairs without duplicate external writes', async () => {
	const root = setupEmberRelay(repos.make('ember-repairs-'), {
		retries: { maxAttempts: 2, backoffMs: 0 },
		writeBeforeModel: true
	});
	const env = freshQuotaEnv(88, 40);
	const calledModels: string[] = [];
	const fsWrites: unknown[] = [];

	const receipt = await runRelay(root, env, {
		outsideAdapter: async (family, action, req) => {
			if (family === 'fs' && action === 'write-file') {
				fsWrites.push(req);
				return { ok: true, path: 'draft-pre.txt' };
			}
			return family === 'tracker' ? { content: 'it-42' } : { commit: 'abc123' };
		},
		modelCaller: async (req) => {
			calledModels.push(req.model);
			if (req.model === 'muse-ember-1.1') {
				throw new Error('transient repair failure');
			}
			return { model: 'gemini-4-hydrogen', costUsd: 0, data: { draft: 'recovered draft' } };
		}
	});

	expect(receipt.status).toBe('passed');
	expect(calledModels).toEqual(['muse-ember-1.1', 'muse-ember-1.1', 'gemini-4-hydrogen']);
	// Both intentional calls execute once each across the whole step.
	expect(fsWrites).toHaveLength(2);
	expect(receipt.actions.filter((a) => a.action === 'fs:write-file')).toHaveLength(2);
	const draft = receipt.steps.find((s) => s.stepId === 'draft');
	expect(draft).toMatchObject({
		status: 'passed',
		attempts: 3,
		winningModel: 'gemini-4-hydrogen',
		fallback: {
			triggered: true,
			fromModel: 'muse-ember-1.1',
			toModel: 'gemini-4-hydrogen',
			reason: 'ember-repairs-exhausted',
			priorAttempts: 2,
			status: 'passed'
		}
	});
	expect(receipt.targetCounts).toEqual({
		'muse-ember-1.1': { attempts: 2, passed: 0, failed: 2, fallbacks: 0 },
		'gemini-4-hydrogen': { attempts: 1, passed: 1, failed: 0, fallbacks: 1 }
	});
});

it('does not bypass explicit model caps or disabled providers', async () => {
	const cases = [
		{
			label: 'pinned model',
			opts: { model: 'muse-ember-1.1' },
			blockedReason: 'explicit-model-cap'
		},
		{
			label: 'maxModel',
			opts: { maxModel: 'muse-ember-1.1' },
			blockedReason: 'explicit-model-cap'
		},
		{
			label: 'HARNESS_FACTORY_MAX_MODEL',
			extraEnv: { HARNESS_FACTORY_MAX_MODEL: 'muse-ember-1.1' },
			blockedReason: 'explicit-model-cap'
		},
		{
			label: 'disabledProviders',
			opts: { disabledProviders: ['gemini'] },
			blockedReason: 'provider-disabled: gemini'
		},
		{
			label: 'HARNESS_DISABLE_GEMINI',
			extraEnv: { HARNESS_DISABLE_GEMINI: '1' },
			blockedReason: 'provider-disabled: gemini'
		}
	];

	for (const c of cases) {
		const root = setupEmberRelay(repos.make('ember-cap-'));
		const env = { ...freshQuotaEnv(93, 95), ...c.extraEnv };
		const modelCaller = vi.fn(async () => {
			throw Object.assign(new Error('429 rate limit'), { code: 'E_MUSE_RATE_LIMIT', status: 429 });
		});

		const receipt = await runRelay(root, env, {
			outsideAdapter: async () => ({ content: 'it-42' }),
			modelCaller,
			...c.opts
		});

		expect(receipt.status, c.label).toBe('failed');
		expect(modelCaller, c.label).toHaveBeenCalledTimes(1);
		expect(modelCaller, c.label).toHaveBeenCalledWith(
			expect.objectContaining({ model: 'muse-ember-1.1' })
		);
		const draft = receipt.steps.find((s) => s.stepId === 'draft');
		expect(draft?.fallback, c.label).toMatchObject({
			triggered: false,
			status: 'blocked',
			blockedReason: c.blockedReason
		});
	}
});
