import { executeGateExit } from '../../output/built-factories/TestFactory/steps/gate-exit/gate-exit';
import { formatCheckFailure, runBatchedChecks } from './checkBatching';
import { checkKey, type SharedCheckCache } from './checkCache';
import type { CheckAttempt, CheckFailure, CheckSnapshot } from './checkExecution.types';
import { checkGit } from './checkGit';
import { kernelPrerequisite, limitPendingSetup } from './checkSnapshot';
import { runCheck } from './checkInvocation';
import { isBuildStep, pendingShards } from './checkReleasePlan';
import { planSharedShards } from './checkSharedPlan';
import { runClaimedShards } from './checkReleaseClaims';
import type { Piece, ReleaseRun, ReleaseShard } from './checkRelease.types';
import type { CheckObservation, CheckPlan, SharedCheck } from './sharedCheck.types';

/** Run every release shard at once. A failure never hides the verdict of an unrelated check. */
export async function runReleaseShards(input: ReleaseRun): Promise<CheckFailure | undefined> {
	const run = limitPendingSetup(input);
	const shards = pendingShards(planSharedShards(run.plan, run.plan.parts), run.satisfied);
	const pieces = new Map<string, Piece[]>();
	const record = (id: string, piece: Piece) => pieces.set(id, [...(pieces.get(id) ?? []), piece]);
	// Every shard settles before its checkout is removed, even when a sibling throws.
	const prerequisite =
		run.claims && run.plan.mode === 'release' && !run.invoke ? kernelPrerequisite() : run.invoke;
	const start = (shard: ReleaseShard) => runShard({ ...run, prerequisite }, shard, record);
	if (run.claims) await runClaimedShards(shards, run.claims, start, run.signal);
	else await Promise.all(shards.map(start));
	run.signal.throwIfAborted();
	observePieces(run, pieces);
	return releaseVerdict(run, pieces);
}

/** Report each check in plan order, and remember the ones whose every piece passed. */
function observePieces(run: ReleaseRun, pieces: ReadonlyMap<string, Piece[]>): void {
	for (const check of run.plan.checks) {
		const own = pieces.get(check.id);
		const previous = run.satisfied.get(check.id);
		if (own) run.observed.push(joinPieces(check, own));
		else if (previous) run.observed.push(previous);
		if (own?.every(({ status }) => status === 'passed')) run.cache.save(check);
	}
}

/** After a failed build or an unsafe cleanup, the rest of the shard cannot give a fair verdict. */
function endsShard(check: SharedCheck, { status, failure }: Piece): boolean {
	return isBuildStep(check) || status === 'blocked' || failure?.kind === 'unsafe-cleanup';
}

async function runFocusedBatch(
	run: ReleaseRun,
	shard: ReleaseShard,
	snapshot: CheckSnapshot,
	record: (id: string, piece: Piece) => void
) {
	const checks = shard.steps.map(({ check }) => check);
	const localObserved: CheckObservation[] = [];
	const failed = await runBatchedChecks(
		{ checks, satisfied: run.satisfied },
		snapshot,
		run.cache as SharedCheckCache,
		localObserved
	);
	const byId = new Map(localObserved.map((obs) => [obs.id, obs]));
	for (const { check } of shard.steps) {
		const obs = byId.get(check.id);
		const isFailed = failed?.check?.id === check.id;
		const status = isFailed ? 'failed' : obs ? 'passed' : 'blocked';
		record(check.id, {
			status,
			shard: shard.name,
			...(isFailed && { detail: failed.detail, failure: failed }),
			...(obs?.log && {
				attempt: {
					status: isFailed ? 'failed' : 'passed',
					durationMs: obs.ms ?? 0,
					survivors: [],
					log: { path: obs.log },
					shardLogs: obs.shardLogs,
					timeoutRetry: obs.timeoutRetry
				} as unknown as CheckAttempt
			}),
			startedAt: obs?.startedAt ?? Date.now()
		});
	}
}

async function runReleaseSteps(
	run: ReleaseRun,
	shard: ReleaseShard,
	snapshot: CheckSnapshot,
	record: (id: string, piece: Piece) => void
): Promise<{ next: number; blocked?: string }> {
	if (run.plan.mode === 'focused' && !run.invoke) {
		await runFocusedBatch(run, shard, snapshot, record);
		return { next: shard.steps.length };
	}
	for (let next = 0; next < shard.steps.length; next++) {
		const { check, reported } = shard.steps[next]!;
		const invoke = reported ? run.invoke : run.prerequisite;
		const piece = await runStep({ ...run, invoke }, snapshot, shard.name, check);
		if (reported) record(check.id, piece);
		if (piece.status !== 'passed' && endsShard(check, piece))
			return { next: next + 1, blocked: piece.detail };
	}
	return { next: shard.steps.length };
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
				const out = await runReleaseSteps(run, shard, snapshot, record);
				next = out.next;
				blocked = out.blocked;
			}
		);
	} catch (error) {
		if (run.signal.aborted) return;
		blocked = error instanceof Error ? error.message : String(error);
	}
	for (const { check } of shard.steps.slice(next).filter(({ reported }) => reported))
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
