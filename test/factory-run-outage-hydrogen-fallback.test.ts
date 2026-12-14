import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
	HYDROGEN_MAX_CONCURRENCY,
	MUSE_OUTAGE_FALLBACK_WAIT_MS,
	MUSE_OUTAGE_MAX_WAIT_MS,
	resolveMuseLimiterConfig
} from '../src/commands/development-tooling/factory-command/factoryRunMuseLimiter';
import { runFactory } from '../src/commands/development-tooling/factory-command/factoryRunRunner';
import { factoryRepos } from './support/factories/factoryDesignRepo';
import { writeRelayFactory } from './support/factories/factoryRunFixture';

const repos = factoryRepos();
const tempDirs: string[] = [];

afterEach(() => {
	repos.cleanup();
	while (tempDirs.length) rmSync(tempDirs.pop()!, { recursive: true, force: true });
});

function makeTempDir(prefix: string): string {
	const dir = mkdtempSync(join(tmpdir(), prefix));
	tempDirs.push(dir);
	return dir;
}

function quotaLine(ts: string, weekly: number, fiveHour: number): string {
	return (
		ts.slice(0, 16).replace('T', ' ') +
		' WET Gemini Models\tWeekly Limit Remaining\t' +
		weekly +
		'%\t2026-12-19T21:47:13Z Gemini Models\tFive Hour Limit Remaining\t' +
		fiveHour +
		'%\t2026-12-13T19:26:28Z'
	);
}

function makeEnv(opts: {
	weeklyRemaining?: number;
	fiveHourRemaining?: number;
	fallbackWaitMs?: number;
	maxWaitMs?: number;
	probeMs?: number;
	museDir?: string;
	hydrogenDir?: string;
	extra?: Record<string, string>;
}): Record<string, string> {
	const home = makeTempDir('outage-home-');
	const stateDir = join(home, 'chief-of-staff', 'state');
	mkdirSync(stateDir, { recursive: true });
	const ts = new Date(Date.now() - 60_000).toISOString();
	writeFileSync(
		join(stateDir, 'quota-log.txt'),
		quotaLine(ts, opts.weeklyRemaining ?? 90, opts.fiveHourRemaining ?? 90),
		'utf8'
	);
	return {
		HOME: home,
		HARNESS_MUSE_LIMITER_DIR: opts.museDir ?? join(home, 'muse-limiter'),
		HARNESS_HYDROGEN_LIMITER_DIR: opts.hydrogenDir ?? join(home, 'hydrogen-limiter'),
		HARNESS_MUSE_OUTAGE_FALLBACK_WAIT_MS: String(opts.fallbackWaitMs ?? 120),
		HARNESS_MUSE_OUTAGE_MAX_WAIT_MS: String(opts.maxWaitMs ?? 600),
		HARNESS_MUSE_OUTAGE_PROBE_MS: String(opts.probeMs ?? 35),
		HARNESS_MUSE_POLL_MS: '15',
		HARNESS_HYDROGEN_POLL_MS: '15',
		...(opts.extra ?? {})
	};
}

function providerDownError(): Error {
	return Object.assign(new Error('PROVIDER_DOWN: Muse provider is down (503)'), {
		code: 'PROVIDER_DOWN'
	});
}

function setupEmberRelay(root: string, twoAiSteps = false): string {
	writeRelayFactory(root);
	const planPath = join(root, 'designs', 'factories', 'Relay', 'factory.json');
	const spec = JSON.parse(readFileSync(planPath, 'utf8'));
	const draft = spec.steps.find((s: { id: string }) => s.id === 'draft');
	draft.ai = { model: 'muse-ember-1.1', effort: 'medium', spendCap: { perRunUsd: 0.2 } };
	if (twoAiSteps) {
		const reviewStep = {
			id: 'review',
			kind: 'ai',
			title: 'Review draft',
			inputs: ['draft'],
			outputs: ['reviewed'],
			outsideActions: ['model-call:sonnet'],
			ai: { model: 'muse-ember-1.1', effort: 'medium', spendCap: { perRunUsd: 0.2 } },
			schema: {
				type: 'object',
				properties: { reviewed: { type: 'string' } },
				required: ['reviewed']
			}
		};
		const publishIdx = spec.steps.findIndex((s: { id: string }) => s.id === 'publish');
		spec.steps.splice(publishIdx, 0, reviewStep);
		const mainFlow = spec.flows?.find((f: { name?: string }) => f.name === 'main');
		if (mainFlow && Array.isArray(mainFlow.steps)) {
			const pIdx = mainFlow.steps.indexOf('publish');
			if (pIdx >= 0) mainFlow.steps.splice(pIdx, 0, 'review');
		}
		const reviewDir = join(root, 'output', 'built-factories', 'Relay', 'steps', 'review');
		mkdirSync(reviewDir, { recursive: true });
		writeFileSync(
			join(reviewDir, 'review.ts'),
			`export async function executeReview(input: Record<string, unknown>, deps: any) {
	const reply = await deps.model({ prompt: 'Review it.', facts: { draft: input.draft } });
	return { reviewed: String(reply.reviewed) };
}\n`
		);
	}
	writeFileSync(planPath, JSON.stringify(spec, null, '\t'));
	return root;
}

const okOutside = async (family: string) =>
	family === 'tracker' ? { content: 'it-42' } : { commit: 'abc123' };

describe('Ember PROVIDER_DOWN -> Hydrogen fallback with gate and concurrency cap', () => {
	it('defaults fallback wait to 5 min, max wait to 6 h, and Hydrogen cap to 3 outside Vitest', () => {
		expect(MUSE_OUTAGE_FALLBACK_WAIT_MS).toBe(5 * 60 * 1000);
		expect(MUSE_OUTAGE_MAX_WAIT_MS).toBe(6 * 60 * 60 * 1000);
		expect(HYDROGEN_MAX_CONCURRENCY).toBe(3);
		const prevVitest = process.env.VITEST;
		try {
			delete process.env.VITEST;
			const cfg = resolveMuseLimiterConfig();
			expect(cfg.outageFallbackWaitMs).toBe(5 * 60 * 1000);
			expect(cfg.outageMaxWaitMs).toBe(6 * 60 * 60 * 1000);
		} finally {
			if (prevVitest !== undefined) process.env.VITEST = prevVitest;
			else delete process.env.VITEST;
		}
	});

	it('down + gate open: waits up to fallback window then runs step on gemini-4-hydrogen with reason ember-unavailable', async () => {
		const root = setupEmberRelay(repos.make('outage-open-'));
		const env = makeEnv({ fallbackWaitMs: 110, probeMs: 35, maxWaitMs: 1_000 });
		const calls: string[] = [];
		const startedAt = Date.now();

		const receipt = await runFactory('Relay', {
			root,
			flow: 'main',
			outDir: 'out',
			inputs: { goal: 'Ship note', trackerItem: 'it-42' },
			env,
			sleep: async () => undefined,
			outsideAdapter: okOutside,
			modelCaller: async (req) => {
				calls.push(req.model);
				if (req.model === 'muse-ember-1.1') throw providerDownError();
				expect(req.model).toBe('gemini-4-hydrogen');
				return { model: 'gemini-4-hydrogen', costUsd: 0, data: { draft: 'hydrogen draft' } };
			}
		});

		expect(Date.now() - startedAt).toBeGreaterThanOrEqual(95);
		expect(receipt.status).toBe('passed');
		expect(calls.filter((m) => m === 'muse-ember-1.1').length).toBeGreaterThanOrEqual(2);
		expect(calls.at(-1)).toBe('gemini-4-hydrogen');
		const draft = receipt.steps.find((s) => s.stepId === 'draft');
		expect(draft).toMatchObject({
			status: 'passed',
			winningModel: 'gemini-4-hydrogen',
			passedRung: { model: 'gemini-4-hydrogen', effort: 'medium' },
			fallback: {
				triggered: true,
				fromModel: 'muse-ember-1.1',
				toModel: 'gemini-4-hydrogen',
				reason: 'ember-unavailable',
				status: 'passed'
			}
		});
	});

	it('down + gate closed (quota / disabled / cap): keeps waiting for Ember and recovers without touching Hydrogen', async () => {
		// Case A: weekly quota exhausted (13% remaining = 87% used -> blocked); Ember recovers on call 4 -> passes on Ember
		const rootA = setupEmberRelay(repos.make('outage-closed-quota-'));
		const envA = makeEnv({ weeklyRemaining: 13, fallbackWaitMs: 80, probeMs: 30, maxWaitMs: 1_200 });
		let emberCalls = 0;
		const modelsA: string[] = [];

		const receiptA = await runFactory('Relay', {
			root: rootA,
			flow: 'main',
			outDir: 'out',
			inputs: { goal: 'Ship note', trackerItem: 'it-42' },
			env: envA,
			sleep: async () => undefined,
			outsideAdapter: okOutside,
			modelCaller: async (req) => {
				modelsA.push(req.model);
				if (req.model === 'muse-ember-1.1') {
					emberCalls += 1;
					if (emberCalls <= 4) throw providerDownError();
					return { model: 'muse-ember-1.1', costUsd: 0, data: { draft: 'ember recovered' } };
				}
				throw new Error('Hydrogen must not be called when gate is closed');
			}
		});

		expect(receiptA.status).toBe('passed');
		expect(modelsA.every((m) => m === 'muse-ember-1.1')).toBe(true);
		const draftA = receiptA.steps.find((s) => s.stepId === 'draft');
		expect(draftA?.winningModel).toBe('muse-ember-1.1');
		expect(draftA?.fallback).toBeUndefined();

		// Case B: explicit model cap (maxModel) + Ember stays down past maxWaitMs -> blocked, 0 Hydrogen calls
		const rootB = setupEmberRelay(repos.make('outage-closed-cap-'));
		const envB = makeEnv({ fallbackWaitMs: 60, probeMs: 30, maxWaitMs: 160 });
		const modelsB: string[] = [];
		const receiptB = await runFactory('Relay', {
			root: rootB,
			flow: 'main',
			outDir: 'out',
			inputs: { goal: 'Ship note', trackerItem: 'it-42' },
			env: envB,
			maxModel: 'muse-ember-1.1',
			sleep: async () => undefined,
			outsideAdapter: okOutside,
			modelCaller: async (req) => {
				modelsB.push(req.model);
				throw providerDownError();
			}
		});

		expect(receiptB.status).toBe('failed');
		expect(modelsB.every((m) => m === 'muse-ember-1.1')).toBe(true);
		const draftB = receiptB.steps.find((s) => s.stepId === 'draft');
		expect(draftB?.errorCode).toBe('PROVIDER_DOWN');
		expect(draftB?.fallback).toMatchObject({
			triggered: false,
			reason: 'ember-unavailable',
			status: 'blocked',
			blockedReason: 'explicit-model-cap'
		});
	});

	it('recovery in between: recovers within fallback window, and later steps re-check Ember health before Hydrogen', async () => {
		// 1. Ember recovers during the 5-min wait window -> stays on Ember, no Hydrogen call
		const root1 = setupEmberRelay(repos.make('outage-mid-recover-'));
		const env1 = makeEnv({ fallbackWaitMs: 400, probeMs: 30, maxWaitMs: 1_000 });
		let calls1 = 0;
		const models1: string[] = [];

		const receipt1 = await runFactory('Relay', {
			root: root1,
			flow: 'main',
			outDir: 'out',
			inputs: { goal: 'Ship note', trackerItem: 'it-42' },
			env: env1,
			sleep: async () => undefined,
			outsideAdapter: okOutside,
			modelCaller: async (req) => {
				models1.push(req.model);
				calls1 += 1;
				if (calls1 <= 2) throw providerDownError();
				return { model: 'muse-ember-1.1', costUsd: 0, data: { draft: 'ember back' } };
			}
		});

		expect(receipt1.status).toBe('passed');
		expect(models1.every((m) => m === 'muse-ember-1.1')).toBe(true);

		// 2. Step 1 (draft) falls back to Hydrogen while Ember is down; Ember recovers before Step 2 (review) -> Step 2 runs on Ember
		const root2 = setupEmberRelay(repos.make('outage-next-step-'), true);
		const env2 = makeEnv({ fallbackWaitMs: 80, probeMs: 30, maxWaitMs: 1_000 });
		let emberUp = false;
		const stepModels: Array<{ stepId: string; model: string }> = [];

		const receipt2 = await runFactory('Relay', {
			root: root2,
			flow: 'main',
			outDir: 'out',
			inputs: { goal: 'Ship note', trackerItem: 'it-42' },
			env: env2,
			sleep: async () => undefined,
			outsideAdapter: okOutside,
			modelCaller: async (req) => {
				stepModels.push({ stepId: req.stepId, model: req.model });
				if (req.model === 'muse-ember-1.1') {
					if (!emberUp) throw providerDownError();
					return { model: 'muse-ember-1.1', costUsd: 0, data: { reviewed: 'ember review ok' } };
				}
				// Hydrogen runs Step 1 (draft), then Ember recovers before Step 2 (review)
				emberUp = true;
				return { model: 'gemini-4-hydrogen', costUsd: 0, data: { draft: 'hydrogen draft' } };
			}
		});

		expect(receipt2.status).toBe('passed');
		const draft2 = receipt2.steps.find((s) => s.stepId === 'draft');
		const review2 = receipt2.steps.find((s) => s.stepId === 'review');
		expect(draft2?.winningModel).toBe('gemini-4-hydrogen');
		expect(draft2?.fallback?.reason).toBe('ember-unavailable');
		expect(review2?.winningModel).toBe('muse-ember-1.1');
		expect(review2?.fallback).toBeUndefined();
		expect(stepModels.filter((c) => c.stepId === 'review').map((c) => c.model)).toEqual([
			'muse-ember-1.1'
		]);
	});

	it('caps concurrent Hydrogen fallback builds to at most 3 at once', async () => {
		const sharedMuseDir = makeTempDir('shared-muse-');
		const sharedHydrogenDir = makeTempDir('shared-hydrogen-');
		let activeHydrogen = 0;
		let maxActiveHydrogen = 0;

		const runs = Array.from({ length: 5 }, (_, i) => {
			const root = setupEmberRelay(repos.make(`outage-cap-${i}-`));
			const env = makeEnv({
				fallbackWaitMs: 40,
				probeMs: 25,
				maxWaitMs: 1_000,
				museDir: sharedMuseDir,
				hydrogenDir: sharedHydrogenDir
			});
			return runFactory('Relay', {
				root,
				flow: 'main',
				outDir: 'out',
				inputs: { goal: `Ship note ${i}`, trackerItem: `it-${i}` },
				env,
				sleep: async () => undefined,
				outsideAdapter: okOutside,
				modelCaller: async (req) => {
					if (req.model === 'muse-ember-1.1') throw providerDownError();
					activeHydrogen += 1;
					if (activeHydrogen > maxActiveHydrogen) maxActiveHydrogen = activeHydrogen;
					await new Promise((r) => setTimeout(r, 90));
					activeHydrogen -= 1;
					return { model: 'gemini-4-hydrogen', costUsd: 0, data: { draft: `h-${i}` } };
				}
			});
		});

		const receipts = await Promise.all(runs);
		expect(receipts.every((r) => r.status === 'passed')).toBe(true);
		expect(maxActiveHydrogen).toBeGreaterThanOrEqual(2);
		expect(maxActiveHydrogen).toBeLessThanOrEqual(3);
	});
});
