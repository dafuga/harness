import { executeGateExit } from '../../output/built-factories/TestFactory/steps/gate-exit/gate-exit';
import type { CheckFailure } from './checkExecution.types';
import { planReleaseShards } from './checkReleasePlan';
import type { HostResult, ReleaseShard } from './checkRelease.types';
import type { CheckObservation, SharedCheck } from './sharedCheck.types';

function partNames({ shard }: CheckObservation): string[] {
	return shard?.split(' ').filter(Boolean) ?? [];
}

function worst(seen: CheckObservation[]): CheckObservation['verdict'] {
	return (['failed', 'blocked'] as const).find((verdict) =>
		seen.some((check) => check.verdict === verdict)
	);
}

/** Return shard names whose reported checks were not executed or cached by any host. */
export function missingSharedParts(
	shards: readonly ReleaseShard[],
	hosts: readonly HostResult[]
): string[] {
	const executed = hosts
		.flatMap(({ result }) => result.checks)
		.filter(({ source }) => source !== 'not-run');
	const ranById = new Map<string, Set<string>>();
	const reusedIds = new Set<string>();
	for (const obs of executed) {
		if (obs.source.endsWith('cache')) reusedIds.add(obs.id);
		const set = ranById.get(obs.id) ?? new Set<string>();
		for (const name of partNames(obs)) set.add(name);
		ranById.set(obs.id, set);
	}
	return shards
		.filter(({ name, steps }) =>
			steps.some(
				({ reported, check }) =>
					reported && !reusedIds.has(check.id) && !ranById.get(check.id)?.has(name)
			)
		)
		.map(({ name }) => name);
}

function joinCheckObservation(
	check: SharedCheck,
	seen: readonly CheckObservation[],
	shards: readonly ReleaseShard[]
): CheckObservation {
	const own = seen.filter(({ id }) => id === check.id);
	const executed = own.filter(({ source }) => source !== 'not-run');
	const ran = new Set(executed.flatMap(partNames));
	const expected = shards.filter(({ steps }) =>
		steps.some((step) => step.reported && step.check.id === check.id)
	);
	const reused = executed.some(({ source }) => source.endsWith('cache'));
	const missing = reused ? [] : expected.filter(({ name }) => !ran.has(name));
	const verdict = worst(executed) ?? (missing.length ? 'blocked' : undefined);
	const times = executed.flatMap(({ startedAt }) => startedAt ?? []);
	const base = executed[0] ?? own[0] ?? { id: check.id, source: 'not-run' as const };
	const { verdict: _old, ...head } = base;
	return {
		...head,
		shard: [...ran].join(' '),
		...(times.length && { startedAt: Math.min(...times) }),
		...(executed.length && { ms: Math.max(...executed.map(({ ms }) => ms ?? 0)) }),
		...(verdict && { verdict })
	};
}

/** Join what every computer ran. A part that no computer reported counts as not run. */
export function joinReleaseHosts(
	checks: readonly SharedCheck[],
	hosts: readonly HostResult[],
	shards: readonly ReleaseShard[] = planReleaseShards(checks)
) {
	const seen = hosts.flatMap(({ result }) => result.checks);
	const joined = checks.map((check) => joinCheckObservation(check, seen, shards));
	const open = joined.filter(({ verdict }) => verdict);
	const parts = hosts.map(({ host, result }) => ({
		host,
		parts: [...new Set(result.checks.filter((c) => c.source !== 'not-run').flatMap(partNames))],
		...(result.detail && { detail: result.detail })
	}));
	return { status: open.length ? ('failed' as const) : ('passed' as const), checks: joined, parts };
}

/** Route the final check verdict through TestFactory's gate-exit step. */
export async function gateCheckVerdict(
	checks: readonly Pick<CheckObservation, 'id' | 'verdict'>[]
): Promise<'passed' | 'failed'> {
	const stepResults = checks.map(({ id, verdict }) => ({ id, status: verdict ?? 'passed' }));
	const passed = stepResults.filter(({ status }) => status === 'passed').length;
	const gate = await executeGateExit(
		{
			stepResults,
			seamChecks: [],
			seamFailures: [],
			baselinePassed: true,
			stepSummary: { total: stepResults.length, passed }
		},
		{} as Parameters<typeof executeGateExit>[1]
	);
	return gate.gateResult === 'passed' && passed === stepResults.length ? 'passed' : 'failed';
}

/** Fail closed through TestFactory gate-exit if any focused check produced no observation. */
export async function gateFocusedObservations(
	checks: readonly SharedCheck[],
	observed: readonly CheckObservation[]
): Promise<CheckFailure | undefined> {
	const ids = new Set(observed.map(({ id }) => id));
	const verdict = await gateCheckVerdict(
		checks.map(({ id }) => ({ id, verdict: ids.has(id) ? undefined : 'blocked' }))
	);
	return verdict === 'passed'
		? undefined
		: { detail: 'TestFactory gate rejected incomplete focused check observations.' };
}
