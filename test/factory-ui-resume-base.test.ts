import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

import { buildStep } from '../src/commands/development-tooling/factory-command/uiWiringRunBuild';
import { resolveResumeCodeBase } from '../src/commands/development-tooling/factory-command/uiWiringResumeBase';
import { verifyUi } from '../src/commands/development-tooling/factory-command/uiWiringSource';
import type { FactoryRunConfig, FactoryRunContext } from '../src/commands/development-tooling/factory-command/factoryRunRunner.types';

const REPO_ROOT = process.cwd();
const PIN_WORK_ROOT = fs.existsSync('/private/tmp/hub-build-pins/pin-work/.git')
	? '/private/tmp/hub-build-pins/pin-work'
	: REPO_ROOT;
const PIN_PATH = path.join(REPO_ROOT, 'output/ember/opus/pins/Scheduled.input.json');
const BUILD_103505 = path.join(REPO_ROOT, 'output/ember/opus/builds/103505/Scheduled');
const REJECTED_5 = path.join(BUILD_103505, 'rejected/5');
const REJECTED_4 = path.join(BUILD_103505, 'rejected/4');
const HAS_REAL_FOLDERS = fs.existsSync(PIN_PATH) && fs.existsSync(path.join(BUILD_103505, 'run-receipt.json')) && fs.existsSync(REJECTED_5);
const REUSED = HAS_REAL_FOLDERS ? JSON.parse(fs.readFileSync(path.join(BUILD_103505, 'run-receipt.json'), 'utf8')).reusedComponents : [];

function loadPin() {
	return JSON.parse(fs.readFileSync(PIN_PATH, 'utf8'));
}

function makeCtx(bagExtra: Record<string, unknown>): FactoryRunContext {
	return {
		bag: { reusedComponents: REUSED, ...bagExtra },
		tally: { costUsd: 0, paidCalls: 0, modelCalls: 0, actions: [] },
		receipts: []
	} as unknown as FactoryRunContext;
}

const tmpDirs: string[] = [];
afterAll(() => {
	for (const d of tmpDirs) fs.rmSync(d, { recursive: true, force: true });
});

function makeCfg(mock = true): FactoryRunConfig {
	const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'resume-base-'));
	tmpDirs.push(outDir);
	return { mock, outDir, root: os.tmpdir() } as unknown as FactoryRunConfig;
}

describe.skipIf(!HAS_REAL_FOLDERS)('build --resume --from code-part --base and auto best rejected', () => {
	it('explicit --base rejected/5 passes with 0 findings and 0 model calls, recording base, hash and origin', async () => {
		const pin = loadPin();
		const ctx = makeCtx({ _resumeBaseDir: REJECTED_5 });
		let modelCalls = 0;
		const step = buildStep(PIN_WORK_ROOT, makeCfg(), ctx, async () => {
			modelCalls++;
			throw new Error('Model must not be called when --base has 0 findings');
		});
		const out = (await step(
			{ ...pin, buildName: 'HubScheduledPage' },
			{ paidModel: async () => ({}), actions: {}, outsideAdapter: async () => ({}) } as any
		)) as Record<string, unknown>;
		expect(modelCalls).toBe(0);
		expect(typeof out['ui-part-code']).toBe('string');
		expect(ctx.tally.codePartBase).toBeDefined();
		expect(ctx.tally.codePartBase?.base).toBe(path.resolve(REJECTED_5));
		expect(ctx.tally.codePartBase?.origin).toBe('explicit-base');
		expect(ctx.tally.codePartBase?.initialFindings).toBe(0);
		expect(ctx.tally.codePartBase?.codeSha256).toMatch(/^[a-f0-9]{64}$/);
	});

	it('refuses --base when planSha256 differs from the current plan', async () => {
		await expect(
			resolveResumeCodeBase({
				baseDir: REJECTED_5,
				expectedPlanSha256: 'f'.repeat(64),
				validate: async () => []
			})
		).rejects.toThrow(/planSha256 mismatch/);
	});

	it('without --base, auto-selects the rejected attempt with the fewest findings (rejected/5) and skips model calls', async () => {
		const pin = loadPin();
		const ctx = makeCtx({ _resumeSourceOutDir: BUILD_103505 });
		let modelCalls = 0;
		const step = buildStep(PIN_WORK_ROOT, makeCfg(), ctx, async () => {
			modelCalls++;
			throw new Error('Model must not be called when auto-selected rejected attempt has 0 findings');
		});
		const out = (await step(
			{ ...pin, buildName: 'HubScheduledPage' },
			{ paidModel: async () => ({}), actions: {}, outsideAdapter: async () => ({}) } as any
		)) as Record<string, unknown>;
		expect(modelCalls).toBe(0);
		expect(typeof out['ui-part-code']).toBe('string');
		expect(ctx.tally.codePartBase?.origin).toBe('auto-best-rejected');
		expect(ctx.tally.codePartBase?.initialFindings).toBe(0);
		expect(ctx.tally.codePartBase?.base).toBe(path.resolve(REJECTED_5));
	});

	it('explicit --base rejected/4 starts Repair 1 directly with rejected/4 as base and includes top rules in prompt', async () => {
		const pin = loadPin();
		const ctx = makeCtx({ _resumeBaseDir: REJECTED_4 });
		const promptsSeen: string[] = [];
		const r5Files = [
			'packages/reports/src/built/components/ScheduledCalendar.svelte',
			'packages/reports/src/built/components/ScheduledCard.svelte',
			'packages/reports/src/built/pages/HubScheduledPage.svelte'
		].map((rel) => ({ path: rel, content: fs.readFileSync(path.join(REJECTED_5, rel), 'utf8') }));
		const step = buildStep(PIN_WORK_ROOT, makeCfg(true), ctx, async (_input, deps) => {
			await (deps as any).model({ systemPrompt: '' });
			return { 'ui-part-code': JSON.stringify({ files: r5Files }) };
		});
		const out = (await step(
			{ ...pin, buildName: 'HubScheduledPage' },
			{
				model: async (req: { systemPrompt: string }) => {
					promptsSeen.push(req.systemPrompt);
					return {};
				},
				actions: {},
				outsideAdapter: async () => ({})
			} as any
		)) as Record<string, unknown>;
		expect(promptsSeen).toHaveLength(1);
		expect(promptsSeen[0]).toContain('Repair 1.');
		expect(promptsSeen[0]).toContain('$props() static defaults ONLY');
		expect(promptsSeen[0]).toContain('let { now = {}, run = {}, items = [] }: Props = $props();');
		expect(promptsSeen[0]).toContain('NEVER reference `document`, `window`, `setTimeout`, `setInterval`');
		expect(ctx.tally.codePartBase?.origin).toBe('explicit-base');
		expect(ctx.tally.codePartBase?.initialFindings).toBeGreaterThan(0);
		expect(typeof out['ui-part-code']).toBe('string');
	});

	it('reports exact child owner when selectRun is declared in $props() but not passed to ScheduledCalendar', () => {
		const pin = loadPin();
		const files = [
			'packages/reports/src/built/components/ScheduledCalendar.svelte',
			'packages/reports/src/built/components/ScheduledCard.svelte',
			'packages/reports/src/built/pages/HubScheduledPage.svelte'
		].map((rel) => {
			let content = fs.readFileSync(path.join(REJECTED_5, rel), 'utf8');
			if (rel.endsWith('HubScheduledPage.svelte')) {
				content = content.replace('selectRun(id);', '');
			}
			return { path: rel, content };
		});
		const issues = verifyUi(
			pin.approvedPlan.uiWiring,
			JSON.stringify({ files }),
			undefined,
			undefined,
			new Set(['packages/reports/src/built/components/PageHeading.svelte'])
		);
		expect(
			issues.some((i) => i.includes('Unmapped prop selectRun') && i.includes('declared in $props() but not passed to <ScheduledCalendar>'))
		).toBe(true);
	});
});
