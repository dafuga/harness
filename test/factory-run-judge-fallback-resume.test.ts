import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { runFactory } from '../src/commands/development-tooling/factory-command/factoryRunRunner';
import { isJudgeStep } from '../src/commands/development-tooling/factory-command/factoryRunFallback';

const dirs: string[] = [];
const makeRoot = (prefix: string) => {
	const dir = mkdtempSync(join(tmpdir(), prefix));
	dirs.push(dir);
	return dir;
};
afterEach(() => {
	while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true });
});

const okQuota = async () => ({ allowed: true as const, reason: 'ok' });

function setupJudgeFactory(root: string, factoryName = 'JudgeResumeFactory') {
	const designDir = join(root, 'designs', 'factories', factoryName);
	const stepsDir = join(root, 'output', 'built-factories', factoryName, 'steps');
	mkdirSync(designDir, { recursive: true });
	for (const id of ['code-part', 'land-wave', 'test-part-and-eye-review', 'finish-build']) {
		mkdirSync(join(stepsDir, id), { recursive: true });
	}
	writeFileSync(
		join(designDir, 'factory.json'),
		JSON.stringify({
			name: factoryName,
			flows: [
				{
					name: 'main',
					steps: ['code-part', 'land-wave', 'test-part-and-eye-review', 'finish-build']
				}
			],
			steps: [
				{ id: 'code-part', kind: 'code', inputs: [], outputs: ['ui-part-code'] },
				{ id: 'land-wave', kind: 'code', inputs: ['ui-part-code'], outputs: ['landed-wave'] },
				{
					id: 'test-part-and-eye-review',
					kind: 'ai',
					inputs: ['ui-part-code'],
					outputs: ['part-review-result'],
					model: 'muse-ember-1.1'
				},
				{ id: 'finish-build', kind: 'code', inputs: ['landed-wave', 'part-review-result'], outputs: ['done'] }
			]
		})
	);
	writeFileSync(
		join(stepsDir, 'code-part', 'code-part.ts'),
		`export async function executeCodePart() { return { 'ui-part-code': 'coded-v1' }; }\n`
	);
	writeFileSync(
		join(stepsDir, 'land-wave', 'land-wave.ts'),
		`export async function executeLandWave(input) { return { 'landed-wave': 'landed:' + input['ui-part-code'] }; }\n`
	);
	writeFileSync(
		join(stepsDir, 'test-part-and-eye-review', 'test-part-and-eye-review.ts'),
		`export async function executeTestPartAndEyeReview(input, deps) {
			const reply = await deps.model({ prompt: 'Judge this part', facts: input });
			return { 'part-review-result': reply };
		}\n`
	);
	writeFileSync(
		join(stepsDir, 'finish-build', 'finish-build.ts'),
		`export async function executeFinishBuild(input) { return { done: input['landed-wave'] + ':' + Boolean(input['part-review-result']) }; }\n`
	);
}

describe('judge Hydrogen fallback on E_MODEL_LIMIT and limit-only resume', () => {
	it('recognizes eye-review and TestFactory steps as judge steps', () => {
		expect(isJudgeStep('test-part-and-eye-review', 'UIBuildFactory')).toBe(true);
		expect(isJudgeStep('diagnose-failures', 'TestFactory')).toBe(true);
		expect(isJudgeStep('render-result-sheet', 'TestFactory')).toBe(true);
		expect(isJudgeStep('code-part', 'UIBuildFactory')).toBe(false);
	});

	it('falls back automatically to gemini-4-hydrogen on E_MODEL_LIMIT for judge steps even when --model pins Ember', async () => {
		const root = makeRoot('judge-fallback-');
		setupJudgeFactory(root);
		const calls: string[] = [];
		const modelCaller = vi.fn(async (req: { model: string }) => {
			calls.push(req.model);
			if (req.model === 'muse-ember-1.1') {
				throw Object.assign(new Error('Muse subscription usage limit reached.'), {
					code: 'E_MODEL_LIMIT'
				});
			}
			return {
				reply: { ok: true, passed: true },
				costUsd: 0.01,
				model: req.model
			};
		});

		const receipt = await runFactory('JudgeResumeFactory', {
			root,
			outDir: join(root, 'out'),
			model: 'muse-ember-1.1',
			geminiQuotaCheck: okQuota,
			modelCaller
		});

		expect(receipt.status).toBe('passed');
		expect(calls).toEqual(['muse-ember-1.1', 'gemini-4-hydrogen']);
		const judgeStep = receipt.steps.find((s) => s.stepId === 'test-part-and-eye-review');
		expect(judgeStep).toMatchObject({
			status: 'passed',
			winningModel: 'gemini-4-hydrogen',
			fallback: {
				triggered: true,
				fromModel: 'muse-ember-1.1',
				toModel: 'gemini-4-hydrogen',
				reason: 'ember-rate-limited',
				status: 'passed'
			}
		});
	});

	it('checkpoints a run stopped only by E_MODEL_LIMIT and resumes from that step without re-running code-part or land-wave', async () => {
		const root = makeRoot('limit-resume-');
		setupJudgeFactory(root);
		const outDir = join(root, 'out');
		const ranSteps: string[] = [];

		// First run: Gemini disabled so E_MODEL_LIMIT stops at test-part-and-eye-review AFTER code-part and land-wave.
		const first = await runFactory('JudgeResumeFactory', {
			root,
			outDir,
			model: 'muse-ember-1.1',
			disabledProviders: ['gemini'],
			geminiQuotaCheck: okQuota,
			onStepOutput: (stepId) => ranSteps.push(stepId),
			modelCaller: async () => {
				throw Object.assign(new Error('Muse subscription usage limit reached.'), {
					code: 'E_MODEL_LIMIT'
				});
			}
		});

		expect(first.status).toBe('failed');
		expect(first.stoppedAt).toBe('test-part-and-eye-review');
		expect(existsSync(join(outDir, 'resume-state.json'))).toBe(true);
		expect(ranSteps).toEqual(['code-part', 'land-wave', 'test-part-and-eye-review']);

		// Resume run: starts at test-part-and-eye-review on gemini-4-hydrogen and skips code-part & land-wave!
		ranSteps.length = 0;
		const resumed = await runFactory('JudgeResumeFactory', {
			root,
			outDir,
			resume: true,
			model: 'gemini-4-hydrogen',
			geminiQuotaCheck: okQuota,
			onStepOutput: (stepId) => ranSteps.push(stepId),
			modelCaller: async (req) => ({
				reply: { ok: true, passed: true },
				costUsd: 0.01,
				model: req.model
			})
		});

		expect(resumed.status).toBe('passed');
		expect(ranSteps).toEqual(['test-part-and-eye-review', 'finish-build']);
		expect(resumed.steps.map((s) => [s.stepId, s.status])).toEqual([
			['code-part', 'passed'],
			['land-wave', 'passed'],
			['test-part-and-eye-review', 'passed'],
			['finish-build', 'passed']
		]);
		// Completed runs retain resume-state.json so --resume --from test-part-and-eye-review can reopen them (5b94cac87f0).
		expect(existsSync(join(outDir, 'resume-state.json'))).toBe(true);
	});

	it('refuses --resume when the prior failure was not a model limit', async () => {
		const root = makeRoot('non-limit-resume-');
		setupJudgeFactory(root);
		const outDir = join(root, 'out');
		const first = await runFactory('JudgeResumeFactory', {
			root,
			outDir,
			model: 'muse-ember-1.1',
			geminiQuotaCheck: okQuota,
			modelCaller: async () => {
				throw Object.assign(new Error('Real eye review failure'), { code: 'PART_REVIEW_FAILED' });
			}
		});
		expect(first.status).toBe('failed');
		expect(existsSync(join(outDir, 'resume-state.json'))).toBe(false);
		await expect(
			runFactory('JudgeResumeFactory', {
				root,
				outDir,
				resume: true,
				model: 'gemini-4-hydrogen',
				geminiQuotaCheck: okQuota
			})
		).rejects.toThrow(/E_MODEL_LIMIT|limit-only/i);
	});
});
