import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { expect, test } from 'vitest';
import { loadChromium } from '../../../src/services/planning-collaboration/design-canvas-service/loadChromium';
import {
	ladderFrom,
	parseTrackerModelSpec
} from '../../../src/utils/agents-providers/parseTrackerModelSpec';
import { coderOptions } from '../../../src/commands/development-tooling/build-command/liveTaskBuild';
import { runPartLadder } from '../../../src/commands/development-tooling/build-command/buildPartLadder';
import {
	mainStage,
	proposeDesignPlan,
	stageSession
} from '../../../src/commands/development-tooling/build-command/designPlanProposal';
import { drawLayout } from '../../../src/commands/development-tooling/build-command/designFromReferences';
import { loadSharedShell } from '../../../src/commands/development-tooling/build-command/designSharedShell';
import type { DrawSession } from '../../../src/commands/development-tooling/build-command/designReferenceDrawing.types';
import type { LadderStepCall } from '../../../src/commands/development-tooling/build-command/buildPartLadder.types';
import type { BuildPart } from '../../../src/commands/development-tooling/build-command/buildTask.types';

test('launcher Haiku rung and part build defaults use max effort', async () => {
	const ladder = ladderFrom();
	expect(parseTrackerModelSpec('haiku', ladder)).toMatchObject({
		model: 'claude-haiku-5-5',
		effort: 'max'
	});
	expect(parseTrackerModelSpec('claude-haiku-5-5', ladder)).toMatchObject({
		model: 'claude-haiku-5-5',
		effort: 'max'
	});
	expect(coderOptions({})).toMatchObject({
		codeModel: 'claude-haiku-5-5',
		intelligence: 'max'
	});

	const seen: LadderStepCall[] = [];
	const part = {
		name: 'Header',
		target: 'src/Header.svelte',
		stages: []
	} as unknown as BuildPart;
	await runPartLadder(part, {
		computer: 'test',
		crop: '',
		rows: [],
		shortlist: [
			{
				id: 'u1',
				name: 'Card',
				source: 'src/Card.svelte',
				import: './Card.svelte',
				kit: true,
				purpose: 'Card container',
				inputs: [],
				states: ['default'],
				preview: 'Card',
				facts: []
			}
		],
		reserve: async () => true,
		release: () => {},
		record: async () => {},
		runStep: async (call) => {
			seen.push(call);
			return { status: 'review', model: call.model, costUsd: 0, checkPassed: false };
		},
		runTester: async () => ({ passed: false, detail: 'keep going' })
	});
	const haikuCalls = seen.filter((c) => c.model === 'claude-haiku-5-5');
	expect(haikuCalls.length).toBeGreaterThanOrEqual(4);
	for (const call of haikuCalls) expect(call.intelligence).toBe('max');
});

test('plan steps via PLAN STEPS use Haiku at max effort', async () => {
	const run = await mkdtemp(tmpdir() + '/plan-haiku-max-');
	try {
		await writeFile(
			join(run, 'step-main-1.json'),
			JSON.stringify({
				inputs: { prompt: 'Plan main' },
				measurement: { model: 'claude-haiku-5-5', costUsd: 0 },
				output: { sections: [{ name: 'Main', description: 'Primary list' }] }
			})
		);
		const session = stageSession(
			{ name: 'Pilot', budget: 1, cwd: run, verbose: false, replies: run },
			run
		);
		await proposeDesignPlan(
			session,
			{ stage: 'main', schema: mainStage, images: [], prompt: 'Plan main' },
			() => {}
		);
		expect(session.attempts[0]).toMatchObject({ model: 'claude-haiku-5-5', effort: 'max' });
	} finally {
		await rm(run, { recursive: true, force: true });
	}
});

test(
	'shared-shell drawing feeds allowed --hx-* tokens and retries token failures on Haiku max without escalating',
	async () => {
		const run = await mkdtemp(tmpdir() + '/draw-token-retry-');
		const browser = await (await loadChromium(process.cwd())).launch();
		try {
			const sharedShell = await loadSharedShell(process.cwd());
			const calls: { model: string; effort: string; prompt: string }[] = [];
			const session: DrawSession = {
				run,
				cwd: run,
				budget: 2,
				attempts: [],
				call: async (_cwd, req) => {
					const callReq = req as { model: string; effort: string; prompt: string };
					calls.push({ model: callReq.model, effort: callReq.effort, prompt: callReq.prompt });
					const bg =
						calls.length === 1 ? 'var(--hx-invented-surface)' : 'var(--hx-color-surface-card)';
					return {
						costUsd: 0,
						data: {
							title: 'Settings: desktop',
							html:
								`<style>.box{background:${bg};color:var(--hx-color-text);padding:24px}</style>` +
								'<section class="box"><h1>Settings</h1><p>Manage connected accounts, sync status and workspace defaults here.</p></section>'
						}
					};
				}
			};
			await drawLayout(
				{
					root: process.cwd(),
					target: 'the page HubSettingsPage',
					layout: 'desktop',
					pictures: [],
					brief: 'Draw Hub settings.',
					compare: false,
					sharedShell
				},
				{ session, browser }
			);
			expect(calls).toHaveLength(2);
			expect(calls[0].prompt).toContain('--hx-color-background');
			expect(calls[0].prompt).toContain('--hx-color-surface-card');
			expect(calls[1].prompt).toContain('--hx-invented-surface');
			expect(calls.map((c) => [c.model, c.effort])).toEqual([
				['claude-haiku-5-5', 'max'],
				['claude-haiku-5-5', 'max']
			]);
		} finally {
			await browser.close();
			await rm(run, { recursive: true, force: true });
		}
	},
	60_000
);
