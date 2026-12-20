import { executeGateExit } from '../../output/built-factories/TestFactory/steps/gate-exit/gate-exit';
import { formatCheckFailure } from './checkBatching';
import { checkKey } from './checkCache';
import type { SharedCheckCache } from './checkCache';
import type { CheckAttempt, CheckFailure, CheckSnapshot } from './checkExecution.types';
import { checkGit } from './checkGit';
import { runCheck } from './checkInvocation';
import { isBuildStep, pendingShards, planReleaseShards } from './checkReleasePlan';
import type { ReleaseShard } from './checkReleasePlan';
import { runClaimedShards, type ReleaseClaims } from './checkReleaseClaims';
import type { CheckObservation, CheckPlan, SharedCheck } from './sharedCheck.types';

interface Piece {
	status: 'passed' | 'failed' | 'blocked';
	shard: string;
	detail?: string;
	failure?: CheckFailure;
	attempt?: CheckAttempt;
	startedAt?: number;
}

export interface ReleaseRun {
	plan: CheckPlan;
	satisfied: ReadonlyMap<string, CheckObservation>;
	signal: AbortSignal;
	cache: Pick<SharedCheckCache, 'save'>;
	observed: CheckObservation[];
	/** Open a prepared, isolated checkout for one shard and close it when the shard ends. */
	open: (checks: SharedCheck[], run: (snapshot: CheckSnapshot) => Promise<void>) => Promise<void>;
	/** Set when other computers share this release: start shards as this computer wins them. */
	claims?: ReleaseClaims;
	invoke?: (snapshot: CheckSnapshot, check: SharedCheck) => Promise<CheckAttempt>;
}

/** Run every release shard at once. A failure never hides the verdict of an unrelated check. */
export async function runReleaseShards(run: ReleaseRun): Promise<CheckFailure | undefined> {
	const shards = pendingShards(planReleaseShards(run.plan.checks, run.plan.parts), run.satisfied);
	const pieces = new Map<string, Piece[]>();
	const record = (id: string, piece: Piece) => pieces.set(id, [...(pieces.get(id) ?? []), piece]);
	// Every shard settles before its checkout is removed, even when a sibling throws.
	const start = (shard: ReleaseShard) => runShard(run, shard, record);
	if (run.claims) await runClaimedShards(shards, run.claims, start, run.signal);
	else await Promise.all(shards.map(start));
	run.signal.throwIfAborted();
	for (const check of run.plan.checks) {
		const own = pieces.get(check.id);
		const previous = run.satisfied.get(check.id);
		if (own) run.observed.push(joinPieces(check, own));
		else if (previous) run.observed.push(previous);
		if (own?.every(({ status }) => status === 'passed')) run.cache.save(check);
	}
	return releaseVerdict(run, pieces);
}

async function runShard(
	run: ReleaseRun,
	shard: ReleaseShard,
	record: (id: string, piece: Piece) => void
) {
	let blocked: string | undefined;
	let next = 0;
	try {
		await run.open(
			shard.steps.map(({ check }) => check),
			async (snapshot) => {
				for (; next < shard.steps.length; next++) {
					const { check, reported } = shard.steps[next]!;
					const piece = await runStep(run, snapshot, shard.name, check);
					if (reported) record(check.id, piece);
					if (piece.status === 'passed') continue;
					if (
						isBuildStep(check) ||
						piece.status === 'blocked' ||
						piece.failure?.kind === 'unsafe-cleanup'
					) {
						blocked = piece.detail;
						next++;
						return;
					}
				}
			}
		);
	} catch (error) {
		if (run.signal.aborted) return;
		blocked = error instanceof Error ? error.message : String(error);
	}
	for (const { check, reported } of shard.steps.slice(next))
		if (reported)
			record(check.id, { status: 'blocked', shard: shard.name, detail: blocked ?? 'Not run.' });
}

async function runStep(
	run: ReleaseRun,
	snapshot: CheckSnapshot,
	shard: string,
	check: SharedCheck
): Promise<Piece> {
	const startedAt = Date.now();
	const attempt = await (run.invoke ?? runCheck)(snapshot, check);
	run.signal.throwIfAborted();
	if (attempt.status !== 'passed') {
		const failure = formatCheckFailure(check, attempt);
		return { status: 'failed', shard, detail: failure.detail, failure, attempt, startedAt };
	}
	checkGit(snapshot.directory, ['diff', '--quiet', 'HEAD', '--']);
	return { status: 'passed', shard, attempt, startedAt };
}

function joinPieces(check: SharedCheck, pieces: Piece[]): CheckObservation {
	const ran = pieces.filter(({ attempt }) => attempt);
	const status = worst(pieces);
	const logs = ran.flatMap(({ attempt }) => [attempt!.log.path, ...(attempt!.shardLogs ?? [])]);
	const retry = ran.find(({ attempt }) => attempt!.timeoutRetry)?.attempt!.timeoutRetry;
	return {
		id: check.id,
		key: checkKey(check),
		source: ran.length ? 'executed' : 'not-run',
		...(status === 'passed' ? {} : { verdict: status }),
		shard: pieces.map(({ shard }) => shard).join(' '),
		...(ran.length
			? {
					startedAt: Math.min(...ran.map(({ startedAt }) => startedAt!)),
					ms: Math.max(...ran.map(({ attempt }) => attempt!.durationMs)),
					log: logs[0]
				}
			: {}),
		...(logs.length > 1 ? { shardLogs: logs } : {}),
		...(retry ? { timeoutRetry: retry } : {})
	};
}

function worst(pieces: Piece[]): Piece['status'] {
	return (
		(['failed', 'blocked'] as const).find((status) => pieces.some((p) => p.status === status)) ??
		'passed'
	);
}

/** TestFactory's gate step owns the final verdict, so a missing result can never count as a pass. */
async function releaseVerdict(
	{ plan, satisfied, claims }: ReleaseRun,
	pieces: Map<string, Piece[]>
): Promise<CheckFailure | undefined> {
	// A part that another computer claimed is that computer's to report.
	const mine = claims
		? plan.checks.filter(({ id }) => pieces.has(id) || satisfied.has(id))
		: plan.checks;
	const results = mine.map((check) => {
		const own = pieces.get(check.id);
		const status = own ? worst(own) : satisfied.has(check.id) ? 'passed' : 'blocked';
		return { id: check.id, status, check, own };
	});
	const open = results.filter(({ status }) => status !== 'passed');
	const gate = await executeGateExit(
		{
			stepResults: results.map(({ id, status }) => ({ id, status })),
			seamChecks: [],
			seamFailures: [],
			baselinePassed: true,
			stepSummary: { total: results.length, passed: results.length - open.length }
		},
		{} as Parameters<typeof executeGateExit>[1]
	);
	if (gate.gateResult === 'passed' && !open.length) return undefined;
	const failures = open.flatMap(({ own, check }) =>
		(own ?? []).flatMap(({ failure }) => (failure ? [{ ...failure, check }] : []))
	);
	const lead = failures.find(({ kind }) => kind === 'unsafe-cleanup') ?? failures[0];
	const lines = open.map(({ id, own }) => {
		const details = (own ?? []).flatMap(({ status, detail }) =>
			status === 'passed' ? [] : [`${status === 'blocked' ? `${id} not run: ` : ''}${detail}`]
		);
		return details.join(' ') || `${id} reported no result.`;
	});
	return {
		...lead,
		detail: `${open.length} of ${results.length} checks did not pass. ${lines.join(' ')}`
	};
}
