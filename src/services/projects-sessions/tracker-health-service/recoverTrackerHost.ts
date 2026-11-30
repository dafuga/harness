// @harness-uid u_qxtkc33atb
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { z } from 'zod';
import type { TrackerNodeConfig } from '../tracker-node-service/trackerNodeConfig.types';
import { trackerHealthRequest } from './trackerHealthApi';
import { trackerRecoveryFailure } from './trackerRecoveryFailure';
import type {
	TrackerRecoveryFailure,
	TrackerRecoveryOutcome,
	TrackerRecoveryPorts,
	TrackerRecoveryState,
	TrackerRecoveryStatus
} from './recoverTrackerHost.types';

const failuresBeforeRestart = 2;
/** A loaded computer has taken 40 s to answer. Only a longer silence counts as hung. */
const statusDeadline = 45_000;
/** The shortest time between restarts. A restart rarely fixes a stall at once, so it waits longer. */
const restartGap = { unanswered: 120_000, dispatch: 900_000 };
/** The standing item that collects every self-recovery restart. */
const incidentNotes = '/items/thxahbtr5k/note';

const stateSchema = z.object({
	failures: z.number().default(0),
	restarted_at: z.number().optional(),
	notes: z.array(z.string()).default([])
});

/** One scheduled check: a status call and the launch dispatch round-trip it reports. */
export async function recoverTrackerHost(
	config: TrackerNodeConfig,
	ports: TrackerRecoveryPorts
): Promise<TrackerRecoveryOutcome> {
	const now = (ports.now ?? Date.now)();
	const path = join(dirname(config.database), 'tracker-recovery.json');
	const state = readState(path);
	const failure = await probe(config, now);
	if (failure?.kind !== 'unanswered') await sendNotes(config, state);
	state.failures = failure ? state.failures + 1 : 0;
	const check = { node: config.node, now, restart: () => ports.restart() };
	const restarted = failure ? await restartIfDue(check, state, failure) : false;
	writeState(path, state);
	return failure ? { ok: false, reason: failure.reason, restarted } : { ok: true, restarted };
}

async function probe(
	config: TrackerNodeConfig,
	now: number
): Promise<TrackerRecoveryFailure | null> {
	try {
		const status = await trackerHealthRequest(config, '/status', undefined, statusDeadline);
		return trackerRecoveryFailure(status as TrackerRecoveryStatus, config.node, now);
	} catch {
		return { kind: 'unanswered', reason: 'the status call did not answer' };
	}
}

async function restartIfDue(
	check: { node: string; now: number; restart: TrackerRecoveryPorts['restart'] },
	state: TrackerRecoveryState,
	{ kind, reason }: TrackerRecoveryFailure
): Promise<boolean> {
	const { node, now } = check;
	if (state.failures < failuresBeforeRestart) return false;
	if (state.restarted_at !== undefined && now - state.restarted_at < restartGap[kind]) return false;
	const restarted = await check.restart();
	const action = restarted
		? 'restarted the Tracker service'
		: 'could not restart the Tracker service (restart command failed)';
	const note = `${node} self-recovery ${action} at ${new Date(now).toISOString()} after ${state.failures} failed checks: ${reason}`;
	state.notes = [...state.notes, note].slice(-20);
	if (restarted) {
		state.restarted_at = now;
		state.failures = 0;
	}
	return restarted;
}

/** A note the service does not accept stays queued for a later check. */
async function sendNotes(config: TrackerNodeConfig, state: TrackerRecoveryState): Promise<void> {
	while (state.notes.length) {
		try {
			await trackerHealthRequest(config, incidentNotes, { text: state.notes[0] });
		} catch {
			return;
		}
		state.notes.shift();
	}
}

/** A missing or damaged state file only restarts the count. */
function readState(path: string): TrackerRecoveryState {
	try {
		return stateSchema.parse(JSON.parse(readFileSync(path, 'utf8')));
	} catch {
		return { failures: 0, notes: [] };
	}
}

function writeState(path: string, state: TrackerRecoveryState): void {
	const staged = `${path}.${process.pid}.tmp`;
	writeFileSync(staged, JSON.stringify(state), { mode: 0o600 });
	renameSync(staged, path);
}
