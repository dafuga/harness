// @harness-uid u_bl6xl2h4a3
import type { z } from 'zod';
import type { trackerCheckWaitReports } from '../../../utils/projects-sessions/trackerMachineWait';
import type { TrackerNativeRuntimeService } from '../TrackerNativeRuntimeService';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { trackerMachineSample } from './trackerFleetSampleSchema';
import { localCheckWaitProofs } from './trackerCheckWaitEvidence';
import { trackerMachineWaitRows, type TrackerMachineWaitRow } from './trackerMachineWaitRows';
import { recordWatchdogAlert } from './trackerHostWatchdogAlerts';
import { readWatchdogAlerts } from './trackerHostWatchdogState';

const maxSampleAge = 135_000;
const overdueCheckGrace = 30 * 60_000;
const overdueKind = 'capacity-check-overdue';

type WaitRuntime = Pick<
	TrackerNativeRuntimeService,
	'role' | 'store' | 'dispatch' | 'fleetSamples' | 'machines' | 'now'
>;
type Sample = z.infer<typeof trackerMachineSample>;
type Evidence = {
	local: string;
	samples: ReadonlyMap<string, Sample>;
	checks: z.infer<typeof trackerCheckWaitReports>;
	resourceHold: (host: string) => string | null;
};

/** The hub alone consumes a wait. The supervisor's bounded poll also rechecks a quiet queue. */
export function trackerMachineWaitTick(runtime: WaitRuntime, queuePath?: string) {
	const { role, store, dispatch, fleetSamples, machines, now } = runtime;
	if (role !== 'hub' || !dispatch) return undefined;
	return async (signal: AbortSignal) => {
		const waits = trackerMachineWaitRows(store.database);
		const evidence: Evidence = {
			local: store.node,
			samples: freshestSamples(fleetSamples?.() ?? []),
			checks: localCheckWaitProofs(waits, store.node, queuePath),
			resourceHold: (host) => machines.peerStartHold(host)
		};
		const overdue = new Set<string>();
		for (const row of waits) {
			signal.throwIfAborted();
			const at = now();
			if (missingChecks(row, evidence, at).length) {
				reportOverdueCheck(store, row, { at, overdue });
				continue;
			}
			if (!hostsReady(row, evidence, at)) continue;
			await dispatch.retryMachineWait(row.id, (currentTime) => {
				const current = trackerMachineWaitRows(store.database, row.id)[0];
				return current?.version === row.version &&
					hostsReady(current, evidence, currentTime) &&
					!missingChecks(current, evidence, currentTime).length
					? current
					: undefined;
			});
		}
		clearResolvedCheckAlerts(store, overdue);
	};
}

function freshestSamples(raw: readonly unknown[]) {
	const samples = new Map<string, Sample>();
	for (const value of raw) {
		const sample = trackerMachineSample.safeParse(value).data;
		if (!sample) continue;
		const prior = samples.get(sample.node);
		if (!prior || Date.parse(prior.at) <= Date.parse(sample.at)) samples.set(sample.node, sample);
	}
	return samples;
}

function freshTime(at: string | null | undefined, now: number, recordedAt: number) {
	const time = at ? Date.parse(at) : NaN;
	return time >= recordedAt && time <= now && now - time <= maxSampleAge;
}

function freshHost(host: string, evidence: Evidence, now: number, recordedAt: number) {
	const sample = evidence.samples.get(host);
	return sample && freshTime(sample.at, now, recordedAt) ? sample : undefined;
}

function runnerReady(host: string, evidence: Evidence, now: number, recordedAt: number) {
	const { runner } = freshHost(host, evidence, now, recordedAt) ?? {};
	return Boolean(
		runner?.enabled &&
		runner.automatic_enabled &&
		!runner.last_error &&
		freshTime(runner.last_tick_at, now, recordedAt) &&
		(runner.capacity?.freeSlots ?? 0) > 0 &&
		!evidence.resourceHold(host)
	);
}

function hostsReady({ wait, recordedAt }: TrackerMachineWaitRow, evidence: Evidence, now: number) {
	if (
		wait.launchHost !== evidence.local &&
		!runnerReady(wait.launchHost, evidence, now, recordedAt)
	)
		return false;
	return wait.prerequisites.every(({ kind, host }) => {
		if (kind === 'host-reachable')
			return host === evidence.local || Boolean(freshHost(host, evidence, now, recordedAt));
		return kind !== 'runner-headroom' || runnerReady(host, evidence, now, recordedAt);
	});
}

function missingChecks(
	{ id, recordedAt, wait }: TrackerMachineWaitRow,
	evidence: Evidence,
	now: number
) {
	return wait.prerequisites.filter((condition) => {
		if (condition.kind !== 'check-receipt') return false;
		const { host, request, commit } = condition;
		const proofs =
			host === evidence.local
				? evidence.checks
				: (freshHost(host, evidence, now, recordedAt)?.check_wait_proofs ?? []);
		return !proofs.some(
			(proof) =>
				proof.item === id &&
				proof.request === request &&
				proof.commit === commit &&
				proof.scope === wait.scope
		);
	});
}

function reportOverdueCheck(
	store: TrackerPersistenceService,
	row: TrackerMachineWaitRow,
	{ at, overdue }: { at: number; overdue: Set<string> }
) {
	if (at < Date.parse(row.wait.nextCheck) + overdueCheckGrace) return;
	const key = `${row.id}:${overdueKind}`;
	const hosts = row.wait.prerequisites.flatMap(({ kind, host }) =>
		kind === 'check-receipt' ? [host] : []
	);
	overdue.add(key);
	recordWatchdogAlert(
		store,
		{
			itemId: row.id,
			key,
			kind: overdueKind,
			identity: row.version,
			reason: `${row.wait.owner} is waiting for an exact ${row.wait.scope} check receipt. The queue on ${[...new Set(hosts)].join(', ')} is more than 30 minutes past the scheduled recheck.`,
			localOnly: true
		},
		at
	);
}

function clearResolvedCheckAlerts(store: TrackerPersistenceService, overdue: ReadonlySet<string>) {
	const previous = Object.entries(readWatchdogAlerts(store));
	const kept = previous.filter(([key, alert]) => alert.kind !== overdueKind || overdue.has(key));
	if (kept.length !== previous.length)
		store.writeMeta({ watchdog_alerts: JSON.stringify(Object.fromEntries(kept)) });
}
