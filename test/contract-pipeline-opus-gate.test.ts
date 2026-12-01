import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import {
	assertModuleOpusApproval,
	assertOpusApproval,
	OpusApprovalGateError
} from '../scripts/contract-pipeline/opusApproval';
import { runOpusReviewGate } from '../scripts/contract-pipeline/opusReviewGate';
import { runCompactBuildCommand } from '../scripts/contract-pipeline/compactBuild';
import type { Draft, ModelRequest } from '../scripts/contract-pipeline/pipeline.types';

const COMMIT = '5efe18ec8ac7fd77fc2564f57981d0e453746199';

function makeDraft(id: string, lane: 'node' | 'browser' = 'node'): Draft {
	return {
		contract: {
			responsibility: `Handles ${id} behavior.`,
			inputs: [{ name: 'value', type: 'string', required: true, description: 'input' }],
			outputs: [{ name: 'ok', type: 'boolean', required: true, description: 'output' }],
			errors: []
		},
		provides: [],
		uses: [],
		states: [{ id: 'ready', description: 'Ready' }],
		rules: ['Returns boolean'],
		exampleTests: [
			{
				title: 'handles read failure',
				state: 'ready',
				caseId: 'read-failure',
				arrange: 'rejected promise',
				assert: 'renders error state',
				evidence: { lane, values: ['error'], throws: null }
			}
		],
		requests: []
	};
}

async function setupBatch(units: string[], drafts: Record<string, Draft>) {
	const dir = await mkdtemp(join(tmpdir(), 'harness-opus-gate-'));
	await mkdir(join(dir, 'drafts'), { recursive: true });
	await mkdir(join(dir, 'tasks'), { recursive: true });
	await writeFile(
		join(dir, 'run.json'),
		JSON.stringify({ item: 'rjvwpp', sourceCommit: COMMIT, units }, null, 2)
	);
	await writeFile(
		join(dir, 'module-map.json'),
		JSON.stringify({
			sourceCommit: COMMIT,
			modules: units.map((id) => ({
				id,
				responsibility: drafts[id].contract.responsibility,
				dependencies: [],
				files: [`src/${id}.ts`]
			})),
			externals: []
		})
	);
	for (const [index, id] of units.entries()) {
		await writeFile(join(dir, 'drafts', `2.${id}.json`), JSON.stringify(drafts[id], null, 2));
		await writeFile(
			join(dir, 'tasks', `feat.${index + 1}.json`),
			JSON.stringify({
				id: `feat.${index + 1}`,
				module: id,
				wantedContract: drafts[id].contract,
				instructions: 'Implement contract.\n{}'
			})
		);
	}
	return dir;
}

function feedbackLoopMock(dir: string, calls: ModelRequest[]) {
	let opusRound = 0;
	return async (req: ModelRequest) => {
		calls.push(req);
		if (req.stage === 'opus-review') {
			opusRound++;
			if (opusRound === 1) {
				expect(req.readOnlyDir).toBe(join(dir, 'drafts'));
				return {
					model: 'claude-opus-5-5',
					costUsd: 0.12,
					sessionId: 'opus-sess-1',
					data: {
						verdicts: [
							{ id: 'pkg.a', verdict: 'APPROVE', feedback: [] },
							{
								id: 'pkg.b',
								verdict: 'CHANGES',
								feedback: ['Row read-failure needs browser lane, not node.']
							}
						]
					}
				};
			}
			expect(req.resume).toBe('opus-sess-1');
			expect(req.prompt).toContain('pkg.b');
			expect(req.prompt).not.toContain('## pkg.a');
			return {
				model: 'claude-opus-5-5',
				costUsd: 0.05,
				sessionId: 'opus-sess-1',
				data: { verdicts: [{ id: 'pkg.b', verdict: 'APPROVE', feedback: [] }] }
			};
		}
		expect(req.stage).toBe('sonnet-revision');
		expect(req.unit).toBe('pkg.b');
		return { model: 'claude-sonnet-5-5', costUsd: 0.03, data: makeDraft('pkg.b', 'browser') };
	};
}

it('refuses Haiku compactBuild without an Opus approval record', async () => {
	const dir = await setupBatch(['pkg.a'], { 'pkg.a': makeDraft('pkg.a') });
	try {
		await expect(assertOpusApproval(dir)).rejects.toThrow(OpusApprovalGateError);
		await expect(runCompactBuildCommand([dir, '1'])).rejects.toThrow('missing opus-approval.json');
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});

it('loops feedback only for flagged modules, approves exact hashes, and reports separate review cost', async () => {
	const dir = await setupBatch(['pkg.a', 'pkg.b'], {
		'pkg.a': makeDraft('pkg.a', 'node'),
		'pkg.b': makeDraft('pkg.b', 'node')
	});
	const calls: ModelRequest[] = [];
	const streamedApprovals: string[][] = [];
	const alertCos = vi.fn(async (_item: string, _message: string) => undefined);
	try {
		const record = await runOpusReviewGate(
			dir,
			{
				root: dir,
				maxRounds: 3,
				budgetUsd: 2,
				onApproved: async (units) => {
					streamedApprovals.push(units);
					for (const id of units) await assertModuleOpusApproval(dir, id);
				}
			},
			{
				alertCos,
				loadSource: async () => ({ 'src/pkg.b.ts': 'export const b = 1;' }),
				model: feedbackLoopMock(dir, calls)
			}
		);
		expect(record.approved).toBe(true);
		expect(record.rounds).toBe(2);
		expect(streamedApprovals).toEqual([['pkg.a'], ['pkg.b']]);
		expect(record.cost.opusUsd).toBeCloseTo(0.17, 6);
		expect(record.cost.sonnetRevisionUsd).toBeCloseTo(0.03, 6);
		expect(record.timing.includedInTimedTarget).toBe(true);
		expect(alertCos).not.toHaveBeenCalled();
		expect(calls.filter((c) => c.stage === 'sonnet-revision')).toHaveLength(1);
		const verified = await assertOpusApproval(dir);
		expect(verified.batchHash).toBe(record.batchHash);
		const costJson = JSON.parse(await readFile(join(dir, 'cost.json'), 'utf8'));
		expect(costJson.reportedCostUsd).toBeCloseTo(0.2, 6);
		expect(costJson.reviewStage.includedInTimedTarget).toBe(true);
		await writeFile(
			join(dir, 'drafts', '4.pkg.b.json'),
			JSON.stringify(makeDraft('pkg.b', 'node'), null, 2)
		);
		await expect(assertOpusApproval(dir)).rejects.toThrow('hash changed');
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});

it('alerts Chief of Staff and leaves build gated when max rounds are exhausted', async () => {
	const dir = await setupBatch(['pkg.a'], { 'pkg.a': makeDraft('pkg.a', 'node') });
	const alertCos = vi.fn(async (_item: string, _message: string) => undefined);
	try {
		await expect(
			runOpusReviewGate(
				dir,
				{ root: dir, maxRounds: 2, budgetUsd: 2 },
				{
					alertCos,
					loadSource: async () => ({}),
					async model(req) {
						if (req.stage === 'opus-review') {
							return {
								model: 'claude-opus-5-5',
								costUsd: 0.08,
								sessionId: 'opus-sess-2',
								data: {
									verdicts: [
										{ id: 'pkg.a', verdict: 'CHANGES', feedback: ['Still unbuildable in node.'] }
									]
								}
							};
						}
						return { model: 'claude-sonnet-5-5', costUsd: 0.02, data: makeDraft('pkg.a', 'node') };
					}
				}
			)
		).rejects.toThrow('did not approve batch after 2 round(s)');
		expect(alertCos).toHaveBeenCalledTimes(1);
		expect(alertCos.mock.calls[0][0]).toBe('rjvwpp');
		expect(alertCos.mock.calls[0][1]).toContain('pkg.a');
		await expect(assertOpusApproval(dir)).rejects.toThrow('has not approved all modules');
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});
