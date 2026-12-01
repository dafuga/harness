// @harness-uid u_h2cj5iwl23
import { readFile, rename, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { z } from 'zod';
import { batchContractHash, loadBatchRun, loadLatestDrafts } from './batchState';
import { matchesModel } from './liveAdapters';

export const OPUS_APPROVAL_FILE = 'opus-approval.json';

export const opusVerdictEntrySchema = z.strictObject({
	verdict: z.enum(['APPROVE', 'CHANGES']),
	feedback: z.array(z.string())
});

export const opusRoundTimingSchema = z.strictObject({
	round: z.number().int().min(1),
	durationMs: z.number().nonnegative(),
	opusDurationMs: z.number().nonnegative(),
	sonnetDurationMs: z.number().nonnegative(),
	flagged: z.number().int().nonnegative()
});

export const opusApprovalRecordSchema = z.strictObject({
	version: z.literal(1),
	approved: z.boolean(),
	approvedAt: z.string(),
	model: z.string(),
	sourceCommit: z.string(),
	batchHash: z.string(),
	contractHashes: z.record(z.string(), z.string()),
	rounds: z.number().int().min(1),
	maxRounds: z.number().int().min(1),
	verdicts: z.record(z.string(), opusVerdictEntrySchema),
	timing: z.strictObject({
		startedAt: z.string(),
		durationMs: z.number().nonnegative(),
		includedInTimedTarget: z.literal(true),
		rounds: z.array(opusRoundTimingSchema)
	}),
	cost: z.strictObject({
		totalUsd: z.number().nonnegative(),
		opusUsd: z.number().nonnegative(),
		sonnetRevisionUsd: z.number().nonnegative(),
		unmeteredCalls: z.number().int().nonnegative()
	})
});

export type OpusApprovalRecord = z.infer<typeof opusApprovalRecordSchema>;

export class OpusApprovalGateError extends Error {
	constructor(message: string) {
		super(message);
		this.name = 'OpusApprovalGateError';
	}
}

export async function writeOpusApproval(
	directory: string,
	record: OpusApprovalRecord
): Promise<string> {
	const parsed = opusApprovalRecordSchema.parse(record);
	const target = join(resolve(directory), OPUS_APPROVAL_FILE);
	const tmp = target + '.tmp';
	await writeFile(tmp, JSON.stringify(parsed, null, 2) + '\n', { mode: 0o600 });
	await rename(tmp, target);
	return target;
}

export async function readOpusApproval(directory: string): Promise<OpusApprovalRecord | undefined> {
	const target = join(resolve(directory), OPUS_APPROVAL_FILE);
	const raw = await readFile(target, 'utf8').catch((error: NodeJS.ErrnoException) => {
		if (error.code === 'ENOENT') return undefined;
		throw error;
	});
	if (raw === undefined) return undefined;
	return opusApprovalRecordSchema.parse(JSON.parse(raw));
}

export async function assertOpusApproval(directory: string): Promise<OpusApprovalRecord> {
	const out = resolve(directory);
	const run = await loadBatchRun(out);
	const drafts = await loadLatestDrafts(out, run.units);
	const record = await readOpusApproval(out);
	if (!record)
		throw new OpusApprovalGateError(
			`Haiku build refused: missing ${OPUS_APPROVAL_FILE} in ${out}. Run Opus contract review before building.`
		);
	if (!record.approved) {
		const pending = run.units.filter((id) => record.verdicts[id]?.verdict !== 'APPROVE');
		throw new OpusApprovalGateError(
			`Haiku build refused: Opus review has not approved all modules (${pending.join(', ') || 'unapproved'}).`
		);
	}
	if (!matchesModel(record.model, 'claude-opus-5-5'))
		throw new OpusApprovalGateError(
			`Haiku build refused: approval model ${record.model} is not claude-opus-5-5.`
		);
	if (record.sourceCommit !== run.sourceCommit)
		throw new OpusApprovalGateError(
			`Haiku build refused: approval sourceCommit ${record.sourceCommit} does not match batch ${run.sourceCommit}.`
		);
	verifyHashes(run.units, drafts, record);
	return record;
}

export async function assertModuleOpusApproval(
	directory: string,
	unitId: string
): Promise<OpusApprovalRecord> {
	const out = resolve(directory);
	const run = await loadBatchRun(out);
	if (!run.units.includes(unitId))
		throw new OpusApprovalGateError(`Haiku build refused: unknown unit ${unitId} for batch.`);
	const drafts = await loadLatestDrafts(out, [unitId]);
	const record = await readOpusApproval(out);
	if (!record)
		throw new OpusApprovalGateError(
			`Haiku build refused for ${unitId}: missing ${OPUS_APPROVAL_FILE}.`
		);
	if (!matchesModel(record.model, 'claude-opus-5-5'))
		throw new OpusApprovalGateError(
			`Haiku build refused for ${unitId}: approval model ${record.model} is not claude-opus-5-5.`
		);
	if (record.sourceCommit !== run.sourceCommit)
		throw new OpusApprovalGateError(`Haiku build refused for ${unitId}: sourceCommit mismatch.`);
	if (record.verdicts[unitId]?.verdict !== 'APPROVE')
		throw new OpusApprovalGateError(
			`Haiku build refused for ${unitId}: module is not approved by Opus.`
		);
	const currentHash = drafts.get(unitId)!.hash;
	if (record.contractHashes[unitId] !== currentHash)
		throw new OpusApprovalGateError(
			`Haiku build refused for ${unitId}: contract hash changed after Opus approval.`
		);
	return record;
}

function verifyHashes(
	units: readonly string[],
	drafts: Awaited<ReturnType<typeof loadLatestDrafts>>,
	record: OpusApprovalRecord
): void {
	const currentHashes: Record<string, string> = {};
	const mismatched: string[] = [];
	for (const id of units) {
		const hash = drafts.get(id)!.hash;
		currentHashes[id] = hash;
		if (record.verdicts[id]?.verdict !== 'APPROVE') mismatched.push(`${id} (not approved)`);
		else if (record.contractHashes[id] !== hash) mismatched.push(`${id} (hash changed)`);
	}
	const extra = Object.keys(record.contractHashes).filter((id) => !(id in currentHashes));
	if (extra.length) mismatched.push(...extra.map((id) => `${id} (unexpected unit)`));
	if (mismatched.length)
		throw new OpusApprovalGateError(
			`Haiku build refused: contract hashes do not match Opus approval: ${mismatched.join(', ')}.`
		);
	if (record.batchHash !== batchContractHash(currentHashes))
		throw new OpusApprovalGateError(
			'Haiku build refused: batch contract hash does not match Opus approval record.'
		);
}
