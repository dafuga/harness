import { test } from 'vitest';
import { expect } from '../../verificationExpect';
import { classifyCheckExecutionContext } from '../../../src/utils/projects-sessions/checkExecutionContext';
import { acknowledgeCosReceipt } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerCosAcknowledged';
import {
	checkHandoffAlertKind,
	getCheckHandoff
} from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerCheckHandoffs';
import { sweepCheckHandoffs } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerCheckHandoffSweep';
import { overdueRecheckMs } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostWatchdogAlerts';
import { cosReceiptReference } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostCos';
import { readWatchdogAlerts } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostWatchdogState';
import { stallAlertKind } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerStallEvents';
import { detachedWorld, REQUEST } from '../../support/trackerDetachedCheckFixture';

const COMMIT = 'a'.repeat(40);
const BASE = 'c'.repeat(40);
const TREE = 'b'.repeat(40);
const REQUEST2 = '318950e9-9117-4caf-b2e3-b3847c176838';
const minute = 60_000;

// The five deterministic failures from run #4983 (parent 496sp3589p, PR #2458).
const replayDetails = [
	['attempt to write a readonly database', 'readonly-queue'],
	[
		'This batch needs automated E2E or a full check. Submit the exact candidates on harbor-mbp-2.',
		'host-routing'
	],
	[
		'The exact candidate is behind the default branch. Rebase the candidate and resubmit.',
		'stale-candidate'
	],
	['The shared Git remote did not accept the check lease.', 'lease-rejected'],
	['Cannot establish resource request owner', 'process-owner']
] as const;

function blockedNote(detail: string, request: string, tag?: string) {
	return (
		`Shared check blocked on MacBook-Pro.local for ${COMMIT} (request ${request}). ` +
		`Mode focused. Tree ${TREE} against base ${BASE}. Batch ${COMMIT.slice(0, 12)}. ` +
		`Elapsed 118967 ms. 0 executed, 0 reused. ${detail}` +
		(tag ? ` Execution context: ${tag}.` : '')
	);
}

function addNote(w: ReturnType<typeof detachedWorld>, id: string, text: string) {
	w.store.appendLocal({ itemId: id, fields: { 'note+': text } });
}

test('classifier maps each #4983 replay detail to its kind and safe default route', () => {
	for (const [detail, kind] of replayDetails) {
		const host = kind === 'lease-rejected' ? 'daniel-primary-mbp' : 'harbor-mbp-2';
		const context = classifyCheckExecutionContext(detail);
		expect(context).toMatchObject({ kind, routeHost: host });
		expect(context?.route).toContain(host);
	}
	expect(classifyCheckExecutionContext(blockedNote(replayDetails[1][0], REQUEST))).toMatchObject({
		kind: 'host-routing'
	});
	expect(
		classifyCheckExecutionContext(
			'waiting on Chief of Staff Sol review and non-sandboxed shared-check submission for PR #2458'
		)
	).toMatchObject({ kind: 'sandbox-submission' });
	expect(classifyCheckExecutionContext('The deployed gate failed twice.')).toBeUndefined();
	expect(classifyCheckExecutionContext('static:lint:. failed.')).toBeUndefined();
	expect(
		classifyCheckExecutionContext('Everything passed. Execution context: lease-rejected.')
	).toMatchObject({ kind: 'lease-rejected' });
});

test('replay #4983: terminal block after five context failures hands off once, no retro', async () => {
	const w = detachedWorld();
	w.seed('replay4983');
	await w.act('replay4983', 'start');
	addNote(
		w,
		'replay4983',
		`Tracker land #2458 exited 1: Landing command failed: bun run (exit 1; $ bun scripts/shared-checks.ts --item "496sp3589p" --commit "${COMMIT}" --exact --json | attempt to write a readonly database | error: script "check" exited with code 1)`
	);
	addNote(w, 'replay4983', blockedNote(replayDetails[1][0], REQUEST, 'host-routing'));
	addNote(w, 'replay4983', blockedNote(replayDetails[2][0], REQUEST2, 'stale-candidate'));
	addNote(w, 'replay4983', blockedNote(replayDetails[3][0], REQUEST, 'lease-rejected'));
	addNote(w, 'replay4983', blockedNote(replayDetails[4][0], REQUEST2, 'process-owner'));
	const at = w.now();
	const reason =
		'waiting on Chief of Staff Sol review and non-sandboxed shared-check submission for PR #2458';
	await w.act('replay4983', 'block', { reason });
	w.stall('replay4983', reason);
	expect(await w.childrenOf('replay4983')).toEqual([]);
	expect(w.alertsFor('replay4983', stallAlertKind)).toEqual([]);
	const alerts = w.alertsFor('replay4983', checkHandoffAlertKind);
	expect(alerts).toHaveLength(1);
	expect(alerts[0].reason).toContain('Owner: Chief of Staff.');
	expect(alerts[0].reason).toContain(
		`Recheck deadline: ${new Date(at + overdueRecheckMs).toISOString()}.`
	);
	expect(alerts[0].reason).toContain(COMMIT);
	expect(alerts[0].reason).toContain('harbor-mbp-2');
	expect(getCheckHandoff(w.store.database, 'replay4983')).toMatchObject({
		kind: 'process-owner',
		commit: COMMIT,
		base: BASE,
		request_id: REQUEST2,
		owner: 'Chief of Staff',
		state: 'active',
		route_host: 'harbor-mbp-2'
	});
	const item = await w.get('replay4983');
	expect(item.status).toBe('blocked');
	expect(item.blocked_reason).toContain('shared-check handoff (process-owner)');
	expect(item.blocked_reason).toContain(COMMIT);
});

test('replay twins: one stall note per unresolved cause despite lag and case variants', async () => {
	const w = detachedWorld();
	w.seed('twin0001a');
	await w.act('twin0001a', 'start');
	const reason = 'The deployed gate failed twice. Waiting for the replay window.';
	await w.act('twin0001a', 'block', { reason });
	w.advance(5 * minute);
	w.stall('twin0001a', reason);
	w.seed('twin0002b');
	await w.act('twin0002b', 'start');
	await w.act('twin0002b', 'block', { reason: 'Waiting on the deploy gate to finish' });
	w.stall('twin0002b', 'waiting on the deploy gate to finish');
	for (const id of ['twin0001a', 'twin0002b']) {
		const children = await w.childrenOf(id);
		expect(children).toHaveLength(1);
		const stallNotes = children[0].notes_log.filter(({ text }: { text: string }) =>
			text.includes('Stall cause')
		);
		expect(stallNotes).toHaveLength(1);
		expect(w.alertsFor(id, stallAlertKind)).toHaveLength(1);
		expect(w.alertsFor(id, checkHandoffAlertKind)).toEqual([]);
	}
});

test('a later shared-check pass cancels the handoff classification', async () => {
	const w = detachedWorld();
	w.seed('pass0001');
	await w.act('pass0001', 'start');
	addNote(w, 'pass0001', blockedNote(replayDetails[1][0], REQUEST, 'host-routing'));
	addNote(
		w,
		'pass0001',
		`Shared check passed on MacBook-Pro.local for ${COMMIT} (request ${REQUEST}).`
	);
	await w.act('pass0001', 'block', { reason: 'The deployed gate failed twice.' });
	expect(getCheckHandoff(w.store.database, 'pass0001')).toBeUndefined();
	expect(w.alertsFor('pass0001', checkHandoffAlertKind)).toEqual([]);
	expect(await w.childrenOf('pass0001')).toHaveLength(1);
});

test('deadline missed unacknowledged escalates exactly once; ack and resume do not', async () => {
	const w = detachedWorld();
	const handOff = async (id: string) => {
		w.seed(id);
		await w.act(id, 'start');
		addNote(w, id, blockedNote(replayDetails[3][0], REQUEST, 'lease-rejected'));
		await w.act(id, 'block', { reason: 'waiting on the shared check' });
	};
	const host = (id: string) => getCheckHandoff(w.store.database, id)?.route_host;
	w.report('harbor-mbp-2');
	await handOff('esc00001');
	expect(host('esc00001')).toBe('harbor-mbp-2');
	const sweep = () => sweepCheckHandoffs(w.store, w.now()).find((row) => row.itemId === 'esc00001');
	expect(sweep()?.action).toBe('waiting');
	w.advance(overdueRecheckMs + minute);
	w.report('dcnuc3');
	expect(sweep()?.action).toBe('escalated');
	expect(host('esc00001')).toBe('dcnuc3');
	sweepCheckHandoffs(w.store, w.now());
	const escalated = w.alertsFor('esc00001', checkHandoffAlertKind);
	expect(escalated).toHaveLength(2);
	expect(escalated[1].reason).toContain('deadline missed');
	expect(escalated[1].reason).toContain('Owner: Chief of Staff.');
	expect(escalated[1].reason).toContain('dcnuc3');
	w.report('daniel-primary-mbp');

	await handOff('ack00001');
	expect(host('ack00001')).toBe('daniel-primary-mbp');
	const alerts = Object.values(readWatchdogAlerts(w.store));
	const ackAlert = w.alertsFor('ack00001', checkHandoffAlertKind)[0];
	expect(acknowledgeCosReceipt(w.store, cosReceiptReference(ackAlert), alerts)).toBe(true);
	w.advance(overdueRecheckMs + minute);
	sweepCheckHandoffs(w.store, w.now());
	expect(w.alertsFor('ack00001', checkHandoffAlertKind)).toHaveLength(1);
	expect(getCheckHandoff(w.store.database, 'ack00001')?.state).toBe('acknowledged');

	await handOff('res00001');
	await w.act('res00001', 'unblock');
	w.advance(overdueRecheckMs + minute);
	sweepCheckHandoffs(w.store, w.now());
	expect(w.alertsFor('res00001', checkHandoffAlertKind)).toHaveLength(1);
	expect(getCheckHandoff(w.store.database, 'res00001')?.state).toBe('cleared');
});

test('completed parent fence: no second report, no escalation, no relaunch', async () => {
	const w = detachedWorld();
	w.seed('done0001');
	await w.act('done0001', 'start');
	addNote(w, 'done0001', blockedNote(replayDetails[3][0], REQUEST, 'lease-rejected'));
	await w.act('done0001', 'block', { reason: 'waiting on the shared check' });
	expect(w.alertsFor('done0001', checkHandoffAlertKind)).toHaveLength(1);
	w.store.appendLocal({ itemId: 'done0001', fields: { status: 'done' } });
	w.stall('done0001', 'waiting on the shared check');
	w.advance(overdueRecheckMs + minute);
	sweepCheckHandoffs(w.store, w.now());
	expect(w.alertsFor('done0001', checkHandoffAlertKind)).toHaveLength(1);
	expect(await w.childrenOf('done0001')).toEqual([]);
	expect(getCheckHandoff(w.store.database, 'done0001')?.state).toBe('cleared');
	expect(await w.get('done0001')).toMatchObject({ status: 'done' });
});
