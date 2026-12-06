import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, test, vi } from 'vitest';
import { ExpectedCliError } from '../../../src/core/errors';
import { checkDesignPlan } from '../../../src/commands/development-tooling/build-command/checkDesignPlan';
import type { Visual } from '../../../src/commands/development-tooling/build-command/checkDesignPlan.types';
import {
	proposeDesignPlan,
	sharedStage,
	stageSession
} from '../../../src/commands/development-tooling/build-command/designPlanProposal';
import type { Elements } from '../../../src/commands/development-tooling/build-command/designCropCandidates.types';
import { withTempDir } from '../../support/temporary';

const runner = vi.hoisted(() => ({ call: vi.fn() }));
vi.mock(
	'../../../src/adapters/agents-providers/module-task-runner-adapter/structuredDesignCall',
	() => ({ structuredDesignCall: runner.call })
);

function tinyPng(width: number, height: number): Buffer {
	const buf = Buffer.alloc(24);
	Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buf, 0);
	buf.writeUInt32BE(width, 16);
	buf.writeUInt32BE(height, 20);
	return buf;
}

const sha = (buf: Buffer) => createHash('sha256').update(buf).digest('hex');

const boardElements: Elements = [
	{
		id: 'e1',
		parent: '-',
		tag: 'main',
		role: '',
		label: '',
		text: '',
		size: '400x300',
		rect: { x: 0, y: 0, width: 400, height: 300 },
		painted: false,
		trimmed: false
	},
	{
		id: 'e2',
		parent: 'e1',
		tag: 'h1',
		role: '',
		label: '',
		text: 'Members',
		size: '200x32',
		rect: { x: 20, y: 20, width: 200, height: 32 },
		painted: true,
		trimmed: false
	}
];

async function writeSplitReceiptRun(root: string, name: string, stages: string[]) {
	const run = join(root, name);
	await mkdir(run, { recursive: true });
	const boardPng = tinyPng(400, 300);
	const boardSha = sha(boardPng);
	await writeFile(join(run, 'artboard-0.png'), boardPng);
	await writeFile(join(run, 'elements.json'), JSON.stringify(boardElements));
	const tableText = ['Non-visual modules', '/artboard-0.png)'].join('\n');
	await writeFile(join(run, 'plan.txt'), tableText + '\n');
	const steps = stages.map((stage) => ({ stage, costUsd: 0.005 }));
	const costUsd = steps.reduce((sum, step) => sum + step.costUsd, 0);
	const picture = { name: 'HubMembersPage', file: 'artboard-0.png', x: 0, y: 0, width: 400, height: 300, sha256: boardSha };
	const plan = {
		pictures: [picture],
		main: [{ name: 'HubMembersPage', image: 'artboard-0.png' }],
		shared: [],
		data: [],
		generation: { steps, costUsd }
	};
	const visual: Visual[] = [
		{ name: 'HubMembersPage', image: 'artboard-0.png', sha256: boardSha, elementIds: [], verdict: 'OK', model: 'claude-haiku-5-5', reason: 'Page artboard verified.' }
	];
	return { run, plan, tableText, visual };
}

describe('split-stage plan receipts in checkDesignPlan', () => {
	test('accepts full PR #1190 split-stage receipts (HubMembersPage run-Ws33mS), split without data-match, mixed legacy/split, and retries', () =>
		withTempDir('plan-split-receipts-pass-', async (root) => {
			const cases: [string, string[]][] = [
				[
					'full-split',
					[
						'data-part-0',
						'data-part-1',
						'data-match-0',
						'data-match-1',
						'main-part-0',
						'main-part-1',
						'shared-part-0',
						'shared-part-1',
						'select-elements-0-0',
						'vision-check-0-0'
					]
				],
				['split-no-repo-match', ['data-part-0', 'main-part-0', 'shared-part-0']],
				['mixed-legacy-split', ['data', 'main-part-0', 'main-part-1', 'shared-part-0']],
				['split-with-retries', ['data-part-0', 'data-part-0', 'main-part-0', 'shared-part-0', 'shared-part-0']],
				['legacy', ['data', 'main', 'shared']]
			];
			for (const [label, stages] of cases) {
				const ctx = await writeSplitReceiptRun(root, label, stages);
				await expect(checkDesignPlan(ctx.run, ctx.plan, ctx.tableText, ctx.visual)).resolves.toMatchObject({
					passed: true
				});
			}
		}));

	test('rejects missing, reversed, interleaved out-of-order, or unrecognized split stages', () =>
		withTempDir('plan-split-receipts-fail-', async (root) => {
			const invalid: [string, string[]][] = [
				['missing-shared', ['data-part-0', 'data-match-0', 'main-part-0']],
				['missing-data', ['main-part-0', 'shared-part-0']],
				['missing-main', ['data-part-0', 'shared-part-0']],
				['reversed', ['main-part-0', 'data-part-0', 'shared-part-0']],
				['interleaved-out-of-order', ['data-part-0', 'main-part-0', 'data-part-1', 'shared-part-0']],
				['unrecognized-stage', ['data-other-0', 'main-part-0', 'shared-part-0']]
			];
			for (const [label, stages] of invalid) {
				const ctx = await writeSplitReceiptRun(root, label, stages);
				await expect(checkDesignPlan(ctx.run, ctx.plan, ctx.tableText, ctx.visual)).rejects.toThrow(
					'Incomplete model-step receipts.'
				);
			}
		}));
});

describe('split shared-part retry feedback in designPlanProposal', () => {
	test('includes prior shared proposal guidance when retrying shared-part-0', () =>
		withTempDir('plan-split-shared-feedback-', async (root) => {
			const prompts: string[] = [];
			runner.call.mockReset();
			runner.call.mockImplementation(async (_cwd: string, req: { model: string; prompt: string }) => {
				prompts.push(req.prompt);
				return {
					model: req.model,
					costUsd: 0.002,
					data: {
						components: [
							{
								name: 'Action button',
								description: 'Primary button',
								usedBy: ['HubMembersPage'],
								decision: 'reuse',
								library: 'ActionButton'
							}
						]
					}
				};
			});
			const session = stageSession({ name: 'HubMembersPage', cwd: root, budget: 1 }, root);
			let tries = 0;
			await proposeDesignPlan(
				session,
				{ stage: 'shared-part-0', schema: sharedStage, images: [], prompt: 'Plan shared parts.' },
				() => {
					tries += 1;
					if (tries === 1) throw new ExpectedCliError('Invalid library field.');
				}
			);
			expect(prompts).toHaveLength(2);
			expect(prompts[1]).toContain('Prior shared proposal:');
			expect(prompts[1]).toContain('Retain all visually supported parts.');
		}));
});
