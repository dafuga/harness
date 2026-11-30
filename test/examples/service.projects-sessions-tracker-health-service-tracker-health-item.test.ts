import { beforeEach, test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import type { TrackerNodeConfig } from '../../src/services/projects-sessions/tracker-node-service/trackerNodeConfig.types';
import type {
	TrackerHealthCheck,
	TrackerHealthReport
} from '../../src/services/projects-sessions/TrackerHealthService.types';
import type { TrackerHealthState } from '../../src/services/projects-sessions/tracker-health-service/trackerHealthState.types';
import { trackerHealthRequest } from '../../src/services/projects-sessions/tracker-health-service/trackerHealthApi';
import {
	raiseTrackerHealthItem,
	recoverTrackerHealthItem
} from '../../src/services/projects-sessions/tracker-health-service/trackerHealthItem';

vi.mock('../../src/services/projects-sessions/tracker-health-service/trackerHealthApi', () => ({
	trackerHealthRequest: vi.fn()
}));

const req = vi.mocked(trackerHealthRequest);
const unitId = 'service.projects-sessions-tracker-health-service-tracker-health-item';
const cfg = { node: 'n1', role: 'hub', apiPort: 1 } as TrackerNodeConfig;
const options = [
	{
		label: 'Send a session to fix it',
		effect: 'Chief of Staff launches a session to find the cause and restore Tracker health',
		recommended: true
	},
	{ label: 'Leave it for now', effect: 'The failure stays; this repeats daily until it passes' }
];
const f = (name: string, detail: string): TrackerHealthCheck => ({
	name,
	ok: false,
	severity: 'fail',
	detail
});
const report = (failing: TrackerHealthCheck[], ok = false): TrackerHealthReport => ({
	at: '2026-01-15T12:00:00.000Z',
	node: 'n1',
	ok,
	checks: failing,
	failing,
	alertProblems: []
});
const st = (extra?: Partial<TrackerHealthState>): TrackerHealthState => ({ checks: {}, ...extra });
const disk = report([f('disk', 'low')]);
const diskFlag = { question: 'Tracker health on n1 is failing: disk: low', options, force: true };

const save = (state: string, name: string, output: unknown, error?: string): void => {
	const symbol = state.startsWith('recover-')
		? 'recoverTrackerHealthItem'
		: 'raiseTrackerHealthItem';
	const entry = error ? { name, input: state, error } : { name, input: state, output };
	recordExampleCases({ unitId, symbol, state, evidence: 'examples-cases', file: `${state}.json` }, [
		entry
	]);
};

beforeEach(() => req.mockReset());

test('with no known item, raise creates one asking Daniel, saves its id and marks it open', async () => {
	const state = st();
	req.mockResolvedValueOnce({ id: 'health0001' });
	const r = report([
		f('webhook', '3 event(s) failing'),
		f('disk', 'low space'),
		f('backup', 'stale')
	]);
	await raiseTrackerHealthItem(cfg, r, state);
	expect(req).toHaveBeenCalledTimes(1);
	expect(req).toHaveBeenCalledWith(cfg, '/items', {
		question: 'Tracker health on n1 is failing: webhook: 3 event(s) failing | disk: low space',
		options,
		force: true,
		title: 'Tracker health on n1 (automatic check)',
		agent: 'tracker',
		owner: 'tracker health',
		needs_daniel: true,
		later: true
	});
	expect(state.item_id).toBe('health0001');
	expect(state.item_open).toBe(true);
	save('raise-creates-a-structured-item-when-none-exists', 'creates item', state);
});

test('a very long failure list is cut to 1500 characters', async () => {
	const state = st();
	req.mockResolvedValueOnce({ id: 'health0001' });
	await raiseTrackerHealthItem(cfg, report([f('webhook', 'x'.repeat(3000))]), state);
	const body = req.mock.calls[0]?.[2] as { question: string };
	expect(body.question).toHaveLength(1500);
	expect(body.question.startsWith('Tracker health on n1 is failing: webhook: xxx')).toBe(true);
	save('raise-truncates-the-question', 'truncates question', body.question.length);
});

test('if the Tracker does not return an id the raise throws and nothing is marked open', async () => {
	const state = st();
	req.mockResolvedValueOnce({});
	await expect(raiseTrackerHealthItem(cfg, disk, state)).rejects.toThrow(
		new TypeError('Tracker health item was refused')
	);
	expect(state.item_id).toBeUndefined();
	expect(state.item_open).toBeUndefined();
	save(
		'raise-refuses-an-item-without-an-id',
		'refuses missing id',
		null,
		'Tracker health item was refused'
	);
});

test('an existing open item is flagged again with the new question instead of creating another', async () => {
	const state = st({ item_id: 'health0001' });
	req.mockResolvedValueOnce({ status: 'open' }).mockResolvedValueOnce({});
	await raiseTrackerHealthItem(cfg, disk, state);
	expect(req.mock.calls).toEqual([
		[cfg, '/items/health0001', undefined],
		[cfg, '/items/health0001/flag', diskFlag]
	]);
	expect(state.item_open).toBe(true);
	save('raise-flags-the-existing-open-item', 'flags open item', state);
});

test('a finished item is reopened and then flagged', async () => {
	const state = st({ item_id: 'health0001' });
	req.mockResolvedValueOnce({ status: 'done' }).mockResolvedValue({});
	await raiseTrackerHealthItem(cfg, disk, state);
	expect(req.mock.calls).toEqual([
		[cfg, '/items/health0001', undefined],
		[cfg, '/items/health0001/reopen', {}],
		[cfg, '/items/health0001/flag', diskFlag]
	]);
	expect(state.item_open).toBe(true);
	save('raise-reopens-a-done-item-before-flagging', 'reopens done item', state);
});

test('an ignored item is never raised again and the open flag is not set', async () => {
	const state = st({ item_id: 'health0001', item_open: false });
	req.mockResolvedValueOnce({ status: 'ignored' });
	await raiseTrackerHealthItem(cfg, disk, state);
	expect(req.mock.calls).toEqual([[cfg, '/items/health0001', undefined]]);
	expect(state.item_open).toBe(false);
	expect(state.item_id).toBe('health0001');
	save('raise-leaves-an-ignored-item-alone', 'leaves ignored item', state);
});

test('if the remembered item no longer exists a new one is created and remembered', async () => {
	const state = st({ item_id: 'gone0001' });
	req.mockResolvedValueOnce({}).mockResolvedValueOnce({ id: 'health0002' });
	await raiseTrackerHealthItem(cfg, disk, state);
	expect(req.mock.calls[1]?.[1]).toBe('/items');
	expect(req.mock.calls[1]?.[2]).toMatchObject({ title: 'Tracker health on n1 (automatic check)' });
	expect(state.item_id).toBe('health0002');
	expect(state.item_open).toBe(true);
	save('raise-replaces-a-vanished-item', 'replaces vanished item', state);
});

test('a failing Tracker request rejects so the caller can fall back', async () => {
	const state = st();
	req.mockRejectedValueOnce(new Error('HTTP 500'));
	await expect(raiseTrackerHealthItem(cfg, disk, state)).rejects.toThrow('HTTP 500');
	expect(state.item_open).toBeUndefined();
	save('raise-propagates-api-errors', 'propagates API error', null, 'HTTP 500');
});

test('recover posts a note, unflags and completes the item, then marks it closed', async () => {
	const state = st({ item_id: 'health0001', item_open: true });
	req.mockResolvedValueOnce({ status: 'open' }).mockResolvedValue({});
	await recoverTrackerHealthItem(cfg, report([], true), state);
	const note = 'recovered at 2026-01-15T12:00:00.000Z: all checks pass';
	expect(req.mock.calls).toEqual([
		[cfg, '/items/health0001', undefined],
		[cfg, '/items/health0001/note', { text: note }],
		[cfg, '/items/health0001/unflag', {}],
		[cfg, '/items/health0001/done', { note, force: true }]
	]);
	expect(state.item_open).toBe(false);
	save('recover-notes-unflags-and-completes-an-open-item', 'recovers open item', state);
});

test('when the report still fails (only the backup check) the note says the backup alert covers the rest', async () => {
	const state = st({ item_id: 'health0001', item_open: true });
	req.mockResolvedValueOnce({ status: 'in_progress' }).mockResolvedValue({});
	await recoverTrackerHealthItem(cfg, report([f('backup', 'stale')], false), state);
	const note =
		'recovered at 2026-01-15T12:00:00.000Z: the checks asked here pass; the backup alert covers what still fails';
	expect(req.mock.calls[1]?.[2]).toEqual({ text: note });
	expect(req.mock.calls[3]?.[2]).toEqual({ note, force: true });
	expect(state.item_open).toBe(false);
	save('recover-mentions-backup-when-report-not-ok', 'mentions backup', note);
});

test('an item that is already done, ignored or without a status is not written to, but the open flag is cleared', async () => {
	for (const readResult of [{ status: 'done' }, { status: 'ignored' }, {}]) {
		req.mockReset();
		const state = st({ item_id: 'health0001', item_open: true });
		req.mockResolvedValueOnce(readResult);
		await recoverTrackerHealthItem(cfg, report([], true), state);
		expect(req.mock.calls).toEqual([[cfg, '/items/health0001', undefined]]);
		expect(state.item_open).toBe(false);
	}
	save('recover-skips-done-ignored-or-missing-items', 'skips terminal items', false);
});
