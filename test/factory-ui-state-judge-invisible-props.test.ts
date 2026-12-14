import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { runPostTestFactoryStateJudge } from '../src/commands/development-tooling/factory-command/factoryRunUiStateJudge';
import { classifyDuplicateAlias, type PlanStateWithReach } from '../src/commands/development-tooling/factory-command/factoryRunUiStateJudgeClassify';
import { buildStateJudgeBatchPrompt } from '../src/commands/development-tooling/factory-command/factoryRunUiStateJudgePlan';

const PAGE = 'packages/reports/src/built/pages/HubNeedsYouAnswerPage.svelte';

function makeAskProps(overrides: Record<string, unknown> = {}) {
	return {
		[PAGE]: {
			ask: {
				id: 'ask-1',
				itemId: 'item-1',
				title: 'Approve the release plan',
				question: 'Should we approve the release plan?',
				options: [{ label: 'Approve plan', recommended: true }],
				confirm: 'deploy',
				createdAt: '2026-12-13T09:00:00.000Z',
				updatedAt: '2026-12-13T09:05:00.000Z',
				syncedAt: '2026-12-13T09:06:00.000Z',
				...overrides
			}
		}
	};
}

describe('state judge invisible-only prop diff classification (NeedsYouAnswer resume-080704)', () => {
	it('classifies disabled and pending approval differing only in updatedAt/syncedAt (no reach) as plan-fault', () => {
		const states: PlanStateWithReach[] = [
			{
				name: 'populated',
				shows: 'Title, question, options with Recommended badge',
				fixtureProps: makeAskProps()
			},
			{
				name: 'disabled',
				shows: 'Submit button disabled',
				fixtureProps: makeAskProps({
					updatedAt: '2026-12-13T09:11:00.000Z',
					syncedAt: '2026-12-13T09:12:00.000Z'
				})
			},
			{
				name: 'pending approval',
				shows: 'Mapped warning with Confirm and Cancel buttons',
				fixtureProps: makeAskProps({
					updatedAt: '2026-12-13T09:12:00.000Z',
					syncedAt: '2026-12-13T09:13:00.000Z'
				})
			}
		];

		const dis = classifyDuplicateAlias(
			{ part: 'HubNeedsYouAnswerPage', state: 'disabled', viewport: 'desktop', sha256: 'a'.repeat(64), identicalTo: 'HubNeedsYouAnswerPage/populated/desktop' },
			states
		);
		expect(dis.kind).toBe('plan-fault');
		expect(dis.reason).toContain('updatedAt');
		expect(dis.reason).toContain('syncedAt');

		const pend = classifyDuplicateAlias(
			{ part: 'HubNeedsYouAnswerPage', state: 'pending approval', viewport: 'desktop', sha256: 'a'.repeat(64), identicalTo: 'HubNeedsYouAnswerPage/populated/desktop' },
			states
		);
		expect(pend.kind).toBe('plan-fault');
	});

	it('keeps real visible differences (status, text, option, flag) and visible createdAt as builder-fault', () => {
		const states: PlanStateWithReach[] = [
			{
				name: 'populated',
				shows: 'Title and options',
				fixtureProps: makeAskProps({ status: 'open', confirm: 'deploy' })
			},
			{
				name: 'differentStatus',
				shows: 'Answered state',
				fixtureProps: makeAskProps({ status: 'answered' })
			},
			{
				name: 'differentTitle',
				shows: 'Updated question title',
				fixtureProps: makeAskProps({ title: 'Different title' })
			},
			{
				name: 'visibleCreated',
				shows: 'Project card with Created date',
				fixtureProps: makeAskProps({ createdAt: '2026-12-14T10:00:00.000Z' })
			}
		];

		for (const state of ['differentStatus', 'differentTitle', 'visibleCreated']) {
			const res = classifyDuplicateAlias(
				{ part: 'HubNeedsYouAnswerPage', state, viewport: 'desktop', sha256: 'a'.repeat(64), identicalTo: 'HubNeedsYouAnswerPage/populated/desktop' },
				states
			);
			expect(res.kind).toBe('builder-fault');
		}
	});

	it('omits "builder fault" from judge prompt and skips model round with planWarnings when batch has only plan-fault aliases', async () => {
		const states: PlanStateWithReach[] = [
			{ name: 'populated', shows: 'Title and options', fixtureProps: makeAskProps() },
			{
				name: 'disabled',
				shows: 'Submit button disabled',
				fixtureProps: makeAskProps({ updatedAt: '2026-12-13T09:11:00.000Z', syncedAt: '2026-12-13T09:12:00.000Z' })
			}
		];
		const prompt = buildStateJudgeBatchPrompt({
			batch: {
				batchIndex: 0,
				states: [{ part: 'HubNeedsYouAnswerPage', state: 'disabled', target: PAGE }],
				images: [],
				duplicateAliases: [
					{ part: 'HubNeedsYouAnswerPage', state: 'disabled', viewport: 'desktop', sha256: 'a'.repeat(64), identicalTo: 'HubNeedsYouAnswerPage/populated/desktop' }
				]
			},
			states
		});
		expect(prompt.toLowerCase()).not.toContain('builder fault');
		expect(prompt).toContain('[PLAN FAULT — NON-BLOCKING — DO NOT FAIL]');

		const dir = mkdtempSync(join(tmpdir(), 'judge-invis-'));
		try {
			const proofDir = join(dir, 'proof-artifacts');
			mkdirSync(proofDir, { recursive: true });
			const sha = 'a'.repeat(64);
			writeFileSync(
				join(proofDir, 'index.json'),
				JSON.stringify({
					entries: [
						{ targetId: 'HubNeedsYouAnswerPage', target: PAGE, state: 'populated', viewport: 'desktop', path: 'pop.png', sha256: sha },
						{ targetId: 'HubNeedsYouAnswerPage', target: PAGE, state: 'disabled', viewport: 'desktop', path: 'dis.png', sha256: sha }
					]
				})
			);
			let modelCalls = 0;
			const res = await runPostTestFactoryStateJudge({
				outDir: dir,
				approvedPlan: { uiWiring: { states } },
				priorReceipts: [
					{
						stepId: 'test-part-and-eye-review',
						status: 'passed',
						attempts: 1,
						costUsd: 0,
						outputs: [],
						judgeImageProof: {
							model: 'test',
							imageCount: 1,
							images: [{ path: 'pop.png', sha256: sha, width: 1440, height: 900, viewport: 'desktop', kind: 'viewport', part: 'HubNeedsYouAnswerPage', state: 'populated' }],
							visibleDetails: ['ok']
						}
					}
				],
				callModel: async () => {
					modelCalls++;
					throw new Error('Should not call model for non-blocking plan-fault alias batch');
				}
			});
			expect(modelCalls).toBe(0);
			expect(res.passed).toBe(true);
			expect(res.failures).toEqual([]);
			expect(res.planWarnings.length).toBe(1);
			expect(res.planWarnings[0]).toContain('disabled');
			expect(res.planWarnings[0]).toContain('updatedAt');
		} finally {
			rmSync(dir, { recursive: true, force: true });
		}
	});
});
