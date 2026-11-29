// @harness-uid u_sbz3zzk4fx
import { readFile } from 'node:fs/promises';
import type { IsolatedResult } from '../../src/utils/reports-media/run-isolated/runIsolated';
import { checkFailureSignatures } from './checkFailureSignatures';

type Failure = ReturnType<typeof checkFailureSignatures>[number];

export interface CheckReplayEvidence {
	commit: string;
	status: 'passed' | 'failed' | 'infrastructure';
	failures: Failure[];
	log?: string;
}

export interface CheckFailureComparison {
	checkId: string;
	classification: 'inherited' | 'candidate-only' | 'ambiguous' | 'infrastructure';
	candidate: CheckReplayEvidence;
	candidateReplay?: CheckReplayEvidence;
	main?: CheckReplayEvidence;
	baselineRepair?: string;
}

export interface InheritedCheckAllowance {
	candidate: string;
	main: string;
	repairs: readonly string[];
}

/** Apply only an explicit release allowance for the exact compared commits and tracked repair. */
export function allowedInheritedFailure(
	comparison: CheckFailureComparison,
	allowance?: InheritedCheckAllowance
): boolean {
	const { classification, baselineRepair, candidate, main } = comparison;
	return (
		classification === 'inherited' &&
		!!baselineRepair &&
		allowance?.candidate === candidate.commit &&
		allowance.main === main?.commit &&
		allowance.repairs.includes(baselineRepair)
	);
}

interface CheckRunEvidence {
	commit: string;
	directory: string;
	result: IsolatedResult;
}

export async function checkReplayEvidence(
	checkId: string,
	{ commit, directory, result }: CheckRunEvidence
): Promise<CheckReplayEvidence> {
	const { status, exitCode, survivors, unknown, log } = result;
	const evidence = { commit, log: log.path, failures: [] };
	if (status === 'timeout' || exitCode === null || survivors.length || unknown)
		return { ...evidence, status: 'infrastructure' };
	if (status === 'passed') return { ...evidence, status };
	const output = await readFile(log.path, 'utf8').catch(() => '');
	return { ...evidence, status, failures: checkFailureSignatures(checkId, output, directory) };
}

export function compareCheckFailures(
	checkId: string,
	candidate: CheckReplayEvidence,
	reruns: { candidate?: CheckReplayEvidence; main?: CheckReplayEvidence },
	equivalent: boolean
): CheckFailureComparison {
	const { candidate: candidateReplay, main } = reruns;
	const result = { checkId, candidate, candidateReplay, main };
	if (candidate.status === 'infrastructure') return { ...result, classification: 'infrastructure' };
	if (!equivalent || !candidateReplay || !identicalFailures(candidate, candidateReplay))
		return { ...result, classification: 'ambiguous' };
	if (main?.status === 'passed') return { ...result, classification: 'candidate-only' };
	if (!main || !identicalFailures(candidate, main))
		return { ...result, classification: 'ambiguous' };
	return { ...result, classification: 'inherited', baselineRepair: baselineRepair(result) };
}

function identicalFailures(left: CheckReplayEvidence, right: CheckReplayEvidence): boolean {
	return (
		left.status === 'failed' &&
		right.status === 'failed' &&
		left.failures.length > 0 &&
		left.failures.length === right.failures.length &&
		left.failures.every(({ id, signature }, index) => {
			const other = right.failures[index];
			return other?.id === id && other.signature === signature;
		})
	);
}

function baselineRepair({
	checkId,
	candidate
}: Pick<CheckFailureComparison, 'checkId' | 'candidate'>) {
	const ids = candidate.failures.map(({ id }) => id);
	if (
		checkId === 'units:check' &&
		ids.length === 3 &&
		ids.includes('unit-registry:stale') &&
		['commit', 'tree'].every((field) =>
			ids.includes(
				`unit-registry:script.run-checks:contract input primaryShardBootstrap.${field} has unknown type`
			)
		)
	)
		return 'z7ks0w';
	if (
		['check:desktop', 'ios:check:limits'].includes(checkId) &&
		ids.length === 1 &&
		ids[0] === 'swift-source-limit:ios/Checks/Native/HubAccountChecks.swift'
	)
		return 'tzd4cw';
}
