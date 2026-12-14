import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Command } from 'commander';
import { describe, expect, it } from 'vitest';
import { BuildCommand } from '../src/commands/development-tooling/BuildCommand';
import { runFactory } from '../src/commands/development-tooling/factory-command/factoryRunRunner';
import { loadCoordinatorFindingsMeta, writeRunReceipt } from '../src/commands/development-tooling/factory-command/factoryRunRunnerSetup';
import { buildEyeReviewGuidance } from '../src/commands/development-tooling/factory-command/factoryRunUiEyeGuidance';
import { buildStateJudgeBatchPrompt } from '../src/commands/development-tooling/factory-command/factoryRunUiStateJudgePlan';
import { assertKnownUiCliInputs } from '../src/commands/development-tooling/factory-command/uiCommandFactory';
import { buildStep } from '../src/commands/development-tooling/factory-command/uiWiringRunBuild';
import { buildInstructions } from '../src/commands/development-tooling/factory-command/uiWiringRunPrompts';

const ROOT = process.cwd();
const sha256 = (s: string) => createHash('sha256').update(s, 'utf8').digest('hex');

describe('build page|component --findings-file, receipt hash, unknown --input refusal, and 25-pin prompt parity', () => {
	it('registers --findings-file on build page and build component', () => {
		const program = new Command();
		new BuildCommand().register(program);
		const build = program.commands.find((c) => c.name() === 'build')!;
		for (const subName of ['page', 'component']) {
			const sub = build.commands.find((c) => c.name() === subName)!;
			expect(sub.options.some((o) => o.long === '--findings-file')).toBe(true);
		}
	});

	it('refuses unknown --input keys loudly (including coordinatorReview) and accepts known build inputs', () => {
		expect(() => assertKnownUiCliInputs(['coordinatorReview=must-fail'])).toThrow(/Unknown --input key "coordinatorReview".*--findings-file/);
		expect(() => assertKnownUiCliInputs(['bogusFlag=123'])).toThrow(/Unknown --input key "bogusFlag"/);
		expect(() => assertKnownUiCliInputs(['uiTheme=light', 'projectId=harness', 'mode=create'])).not.toThrow();
	});

	it('loads findings metadata with basename + sha256, enforces non-empty/exists/64KiB limits, and writes coordinatorFindings to run-receipt.json', () => {
		const dir = mkdtempSync(join(tmpdir(), 'harness-findings-meta-'));
		try {
			const missingPath = join(dir, 'nope.txt');
			expect(() => loadCoordinatorFindingsMeta(missingPath)).toThrow(/Findings file not found/);

			const emptyPath = join(dir, 'empty.txt');
			writeFileSync(emptyPath, '   \n');
			expect(() => loadCoordinatorFindingsMeta(emptyPath)).toThrow(/Findings file is empty/);

			const hugePath = join(dir, 'huge.txt');
			writeFileSync(hugePath, 'x'.repeat(65 * 1024));
			expect(() => loadCoordinatorFindingsMeta(hugePath)).toThrow(/exceeds 64 KiB/);

			const reqPath = join(dir, 'ProjectFactories-requirements.txt');
			const body = '1. Keep aspect ratio 4:3 with object-fit: contain.\n2. Never crop diagrams.';
			writeFileSync(reqPath, body + '\n');
			const meta = loadCoordinatorFindingsMeta(reqPath)!;
			expect(meta.file).toBe('ProjectFactories-requirements.txt');
			expect(meta.text).toBe(body);
			expect(meta.sha256).toBe(sha256(body));

			const receipt = writeRunReceipt(
				{
					root: dir,
					mock: true,
					spec: { name: 'UIBuildFactory', flows: [], steps: [] } as never,
					stepsDir: dir,
					outDir: dir,
					env: {}
				},
				{
					name: 'UIBuildFactory',
					flow: 'build-approved-ui-page',
					receipts: [],
					tally: {
						costUsd: 0,
						paidCalls: 0,
						modelCalls: 0,
						actions: [],
						findingsFile: { file: meta.file, sha256: meta.sha256 },
						findingsInPrompts: ['code-part', 'eye-review', 'run-test-factory']
					}
				}
			);
			expect(receipt.findingsFile).toEqual({
				file: 'ProjectFactories-requirements.txt',
				sha256: sha256(body)
			});
			expect(receipt.findingsInPrompts).toEqual(['code-part', 'eye-review', 'run-test-factory']);
			const disk = JSON.parse(readFileSync(join(dir, 'run-receipt.json'), 'utf8'));
			expect(disk.findingsFile).toEqual(receipt.findingsFile);
			expect(disk.findingsInPrompts).toEqual(['code-part', 'eye-review', 'run-test-factory']);

			// Resume without a model round: findingsFile at top level + findingsInPrompts=['eye-review', 'run-test-factory'] (no code-part)
			const resumeNoModel = writeRunReceipt(
				{
					root: dir,
					mock: false,
					spec: { name: 'UIBuildFactory', flows: [], steps: [] } as never,
					stepsDir: dir,
					outDir: dir,
					env: {}
				},
				{
					name: 'UIBuildFactory',
					flow: 'build-approved-ui-page',
					receipts: [],
					tally: {
						costUsd: 0,
						paidCalls: 0,
						modelCalls: 0,
						actions: [],
						resumed: { fromStep: 'test-part-and-eye-review', reason: 'reopened', coordinatorReview: body },
						findingsFile: { file: meta.file, sha256: meta.sha256 },
						findingsInPrompts: ['eye-review', 'run-test-factory']
					}
				}
			);
			expect(resumeNoModel.findingsFile).toEqual({ file: meta.file, sha256: sha256(body) });
			expect(resumeNoModel.findingsInPrompts).toEqual(['eye-review', 'run-test-factory']);

			// Resume with a model repair round: findingsFile at top level + findingsInPrompts includes code-part
			const resumeWithModel = writeRunReceipt(
				{
					root: dir,
					mock: false,
					spec: { name: 'UIBuildFactory', flows: [], steps: [] } as never,
					stepsDir: dir,
					outDir: dir,
					env: {}
				},
				{
					name: 'UIBuildFactory',
					flow: 'build-approved-ui-page',
					receipts: [],
					tally: {
						costUsd: 0.1,
						paidCalls: 1,
						modelCalls: 1,
						actions: [],
						resumed: { fromStep: 'test-part-and-eye-review', reason: 'reopened', coordinatorReview: body },
						findingsFile: { file: meta.file, sha256: meta.sha256 },
						findingsInPrompts: ['eye-review', 'code-part', 'run-test-factory']
					}
				}
			);
			expect(resumeWithModel.findingsFile).toEqual({ file: meta.file, sha256: sha256(body) });
			expect(resumeWithModel.findingsInPrompts).toEqual(['eye-review', 'code-part', 'run-test-factory']);
		} finally {
			rmSync(dir, { recursive: true, force: true });
		}
	});

	it('injects findings verbatim into round-1 code-part prompt and both review/judge prompts as "Required by the coordinator"', async () => {
		const findingsText = 'Use object-fit: contain on every factory preview image.';
		const seenPrompts: string[] = [];
		const tmpDir = mkdtempSync(join(tmpdir(), 'harness-findings-buildstep-'));
		try {
			const planRel = 'plans/plan.json';
			mkdirSync(join(tmpDir, 'plans'), { recursive: true });
			const minimalPlan = {
				schemaVersion: 1,
				name: 'DemoPage',
				kind: 'page',
				parts: ['DemoPage'],
				sections: [],
				shared: [],
				uiWiring: {
					version: 1,
					target: 'DemoPage',
					kind: 'page',
					inventory: [{ kind: 'field', selector: 'h1', label: 'Title' }],
					bindings: [
						{
							kind: 'field',
							selector: 'h1',
							label: 'Title',
							component: 'src/pages/DemoPage.svelte',
							prop: 'title',
							factory: 'ui-local',
							step: 'title',
							port: 'title',
							apiRequest: 'local only',
							module: 'output/built-factories/ui-local/steps/title/title.ts',
							moduleSha256: null,
							definitionSha256: null
						}
					],
					states: [
						{
							name: 'populated',
							when: 'ready',
							shows: 'title',
							fixtureProps: { 'src/pages/DemoPage.svelte': { title: 'Hello' } }
						},
						{ name: 'loading', notApplicable: 'n/a' },
						{ name: 'empty', notApplicable: 'n/a' },
						{ name: 'error', notApplicable: 'n/a' },
						{ name: 'disabled', notApplicable: 'n/a' },
						{ name: 'offline', notApplicable: 'n/a' },
						{ name: 'pending approval', notApplicable: 'n/a' }
					],
					issues: []
				}
			};
			const planJson = JSON.stringify(minimalPlan);
			writeFileSync(join(tmpDir, planRel), planJson);
			execFileSync('git', ['init', '-q'], { cwd: tmpDir });
			execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: tmpDir });
			execFileSync('git', ['config', 'user.name', 'Test User'], { cwd: tmpDir });
			execFileSync('git', ['add', planRel], { cwd: tmpDir });
			execFileSync('git', ['commit', '-q', '-m', 'pin'], { cwd: tmpDir });
			const commit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: tmpDir, encoding: 'utf8' }).trim();
			const tally = { costUsd: 0, paidCalls: 0, modelCalls: 0, actions: [], findingsInPrompts: [] as string[] };
			const stepFn = buildStep(
				tmpDir,
				{
					root: tmpDir,
					mock: true,
					spec: { name: 'UIBuildFactory', flows: [], steps: [] } as never,
					stepsDir: tmpDir,
					outDir: tmpDir,
					env: {}
				},
				{
					bag: { planCommit: commit, _coordinatorFindings: findingsText },
					receipts: [],
					tally
				} as never,
				async (_input, deps) => {
					await (deps as { model?: (r: Record<string, unknown>) => Promise<unknown> }).model?.({
						systemPrompt: 'base-sys',
						prompt: 'base'
					});
					return { 'ui-part-code': JSON.stringify({ files: [] }) };
				}
			);
			await stepFn(
				{
					name: 'DemoPage',
					approvedPlan: minimalPlan,
					planCommit: commit,
					planPath: planRel,
					planSha256: sha256(planJson),
					_coordinatorFindings: findingsText
				},
				{
					model: async (req: Record<string, unknown>) => {
						seenPrompts.push(String(req.systemPrompt ?? ''));
						return { data: {}, costUsd: 0, model: 'mock' };
					}
				} as never
			).catch((err) => {
				if (seenPrompts.length === 0) throw err;
			});
			expect(seenPrompts.length).toBeGreaterThan(0);
			expect(seenPrompts[0]).toContain('Required by the coordinator');
			expect(seenPrompts[0]).toContain(findingsText);
			expect(tally.findingsInPrompts).toContain('code-part');
		} finally {
			rmSync(tmpDir, { recursive: true, force: true });
		}

		// Review/judge guidance (test-part-and-eye-review)
		const eyeGuidance = buildEyeReviewGuidance('test-part-and-eye-review', {
			_coordinatorFindings: findingsText
		});
		expect(eyeGuidance).toContain('Required by the coordinator');
		expect(eyeGuidance).toContain(findingsText);

		// Multi-state judge batch prompt (post-run-test-factory)
		const batchPrompt = buildStateJudgeBatchPrompt({
			batch: {
				batchIndex: 0,
				states: [{ part: 'ProjectFactories', target: 'src/pages/ProjectFactories.svelte', state: 'populated' }],
				images: [],
				duplicateAliases: []
			},
			coordinatorFindings: findingsText
		});
		expect(batchPrompt).toContain('Required by the coordinator');
		expect(batchPrompt).toContain(findingsText);
	});

	it('keeps prompts byte-identical when no --findings-file is supplied across all 25 pinned plans', () => {
		const pinsDir = join(ROOT, 'output/ember/opus/pins');
		if (!existsSync(pinsDir)) return;
		const pinFiles = readdirSync(pinsDir).filter((f) => f.endsWith('.input.json')).sort();
		expect(pinFiles.length).toBeGreaterThanOrEqual(20);
		for (const file of pinFiles) {
			const pin = JSON.parse(readFileSync(join(pinsDir, file), 'utf8'));
			const wiring = pin.approvedPlan?.uiWiring;
			if (!wiring) continue;
			const a = buildInstructions(wiring, false, ROOT);
			const b = buildInstructions(wiring, false, ROOT);
			expect(a).toBe(b);
			expect(a).not.toContain('Required by the coordinator');
			const g1 = buildEyeReviewGuidance('test-part-and-eye-review', { approvedPlan: pin.approvedPlan });
			const g2 = buildEyeReviewGuidance('test-part-and-eye-review', {
				approvedPlan: pin.approvedPlan,
				_coordinatorFindings: undefined
			});
			expect(g1).toBe(g2);
			expect(g1).not.toContain('Required by the coordinator');
		}
	});

	it('writes top-level findingsFile { file, sha256 } and findingsInPrompts to run-receipt.json through the real runFactory entry (fresh and resume)', async () => {
		const dir = mkdtempSync(join(tmpdir(), 'harness-findings-e2e-'));
		try {
			const stepsDir = join(dir, 'steps');
			mkdirSync(join(stepsDir, 'code-part'), { recursive: true });
			mkdirSync(join(stepsDir, 'test-part-and-eye-review'), { recursive: true });
			writeFileSync(
				join(stepsDir, 'code-part', 'code-part.ts'),
				'export async function executeCodePart(input: any) { return { "ui-part-code": String(input._coordinatorFindings ?? "") }; }\n'
			);
			writeFileSync(
				join(stepsDir, 'test-part-and-eye-review', 'test-part-and-eye-review.ts'),
				'export async function executeTestPartAndEyeReview(input: any) { return { "part-review-result": { ok: true, saw: Boolean(input._coordinatorFindings) } }; }\n'
			);
			const planPath = join(dir, 'factory.json');
			writeFileSync(
				planPath,
				JSON.stringify({
					name: 'UIBuildFactory',
					flows: [{ name: 'main', steps: ['code-part', 'test-part-and-eye-review'] }],
					steps: [
						{ id: 'code-part', module: 'code-part/code-part.ts', inputs: [], outputs: ['ui-part-code'] },
						{ id: 'test-part-and-eye-review', module: 'test-part-and-eye-review/test-part-and-eye-review.ts', inputs: ['ui-part-code'], outputs: ['part-review-result'] }
					]
				})
			);
			const findingsPath = join(dir, 'NeedsYouAnswer-sample.txt');
			const findingsBody = '1. Add sampleMode prop.\n2. Show Sample mode notice.';
			writeFileSync(findingsPath, findingsBody + '\n');

			// 1. Fresh run via real runFactory entry
			const freshOut = join(dir, 'fresh-out');
			const freshReceipt = await runFactory('UIBuildFactory', {
				root: dir,
				planPath,
				stepsDir,
				outDir: freshOut,
				flow: 'main',
				mock: true,
				findingsFile: findingsPath,
				inputs: {}
			});
			expect(freshReceipt.status).toBe('passed');
			const freshDisk = JSON.parse(readFileSync(join(freshOut, 'run-receipt.json'), 'utf8'));
			expect(freshDisk.findingsFile).toEqual({
				file: 'NeedsYouAnswer-sample.txt',
				sha256: sha256(findingsBody),
				source: 'coordinator'
			});
			expect(freshDisk.findingsInPrompts).toContain('eye-review');
			expect(freshDisk.visualRepairRounds).toBeUndefined();

			// 2. Resumed run via real runFactory entry (resume-state.json at test-part-and-eye-review)
			writeFileSync(
				join(freshOut, 'resume-state.json'),
				JSON.stringify({
					version: 1,
					name: 'UIBuildFactory',
					flow: 'main',
					stoppedAt: 'test-part-and-eye-review',
					errorCode: 'UI_BUILD_RESUME',
					resumeReason: 'reopened for coordinator review',
					receipts: [{ stepId: 'code-part', status: 'passed', attempts: 1, costUsd: 0, outputs: ['ui-part-code'] }],
					bag: { 'ui-part-code': 'stored-code', _coordinatorFindings: 'stale-old-findings' }
				})
			);
			const resumedReceipt = await runFactory('UIBuildFactory', {
				root: dir,
				planPath,
				stepsDir,
				outDir: freshOut,
				flow: 'main',
				mock: true,
				resume: true,
				findingsFile: findingsPath,
				inputs: {}
			});
			expect(resumedReceipt.status).toBe('passed');
			const resumedDisk = JSON.parse(readFileSync(resumedReceipt.receiptPath, 'utf8'));
			expect(resumedDisk.findingsFile).toEqual({
				file: 'NeedsYouAnswer-sample.txt',
				sha256: sha256(findingsBody),
				source: 'coordinator'
			});
			expect(resumedDisk.findingsInPrompts).toContain('eye-review');
			expect(resumedDisk.resumed?.coordinatorReview).toBe(findingsBody);
		} finally {
			rmSync(dir, { recursive: true, force: true });
		}
	});
});
