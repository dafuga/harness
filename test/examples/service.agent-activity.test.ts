import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { afterEach, beforeEach, test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { ExpectedCliError } from '../../src/core/development-tooling/errors';
import { AgentActivityService } from '../../src/services/agents-providers/agent-activity-service/AgentActivityService';
import { AgentRegistryRepository } from '../../src/services/agents-providers/agent-activity-service/AgentRegistryRepository';

const { find } = vi.hoisted(() => ({ find: vi.fn() }));
vi.mock(
	'../../src/services/agents-providers/agent-activity-service/ProcessIdentityAdapter',
	() => ({
		ProcessIdentityAdapter: class {
			find = find;
		}
	})
);

const T = (hm: string) => `2026-11-14T10:${hm}.000Z`;
const [T0, T05, T30] = [T('00:00'), T('05:00'), T('30:00')];
const dirs: string[] = [];
let root = '';
let service: AgentActivityService;
let repo: AgentRegistryRepository;
const mkDir = () => (dirs.push(mkdtempSync(join(tmpdir(), 'agents-'))), dirs.at(-1)!);
const at = (iso: string) => vi.setSystemTime(new Date(iso));
const co = (path: string, branch: string, p = true) => ({ path, branch, head: null, primary: p });
const ids = (r: { roster: Array<{ id: string }> }) => r.roster.map((e) => e.id);
const put = (p: string, s: string) => (
	mkdirSync(dirname(p), { recursive: true }),
	writeFileSync(p, s)
);
const metaBase = { unitId: 'service.agent-activity', evidence: 'examples-cases' };
const trace = (symbol: string, state: string, output: unknown) =>
	recordExampleCases({ ...metaBase, symbol, state, file: `${state}.json` }, [
		{ name: state, input: {}, output }
	]);
async function rejects(run: () => Promise<unknown>, message: string): Promise<void> {
	const caught = await run().catch((error: unknown) => error);
	expect(caught).toBeInstanceOf(ExpectedCliError);
	expect((caught as Error).message).toBe(message);
}
async function seed(id: string, beatAt: string, endAt?: string): Promise<void> {
	const a = { schemaVersion: 1 as const, id, label: id, provider: null, model: null, pid: null };
	const b = { processStartedAt: null, registeredAt: '2026-11-01T00:00:00.000Z', ttlSeconds: 900 };
	const beat = { at: beatAt, branch: null, task: null, loop: null, units: [] };
	await repo.register({ ...a, ...b }, beat);
	if (endAt) await repo.finish(id, { at: endAt, status: 'completed', outcome: null });
}
beforeEach(() => {
	find.mockReset().mockReturnValue({ exists: undefined, startedAt: null });
	vi.useFakeTimers({ toFake: ['Date'] });
	at(T0);
	root = mkDir();
	service = new AgentActivityService(root, [co(root, 'feature/x')]);
	repo = new AgentRegistryRepository(root);
});
afterEach(() => {
	vi.useRealTimers();
	for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});
test('Register validates the statement, saves it and returns the stored agent', async () => {
	const a = { id: 'agent-1', label: ' Builder ', provider: 'openai', model: 'gpt' };
	const b = { task: 'Write tests', units: 'unit.b, unit.a,unit.b', ttl: '120' };
	const agent = await service.register({ ...a, ...b });
	const r1 = { schemaVersion: 1, id: 'agent-1', label: 'Builder', provider: 'openai' };
	const r2 = { model: 'gpt', pid: null, processStartedAt: null, registeredAt: T0, ttlSeconds: 120 };
	const b1 = { at: T0, branch: 'feature/x', task: 'Write tests', loop: null };
	const beat = { ...b1, units: ['unit.a', 'unit.b'] };
	expect(agent).toEqual({ registration: { ...r1, ...r2 }, beat, end: null });
	expect(await repo.read('agent-1')).toEqual(agent);
	expect(find).not.toHaveBeenCalled();
	const other = new AgentActivityService(root, [co(join(root, 'x'), 'main')]);
	const anon = await other.register({ label: 'Anon' });
	expect(anon.registration.id).toMatch(/^[0-9a-f-]{36}$/);
	expect(anon.registration.ttlSeconds).toBe(900);
	expect(anon.beat.branch).toBeNull();
	trace('register', 'register-stores-statement-and-first-heartbeat', agent);
});
test('Register refuses a missing label, a bad id, a bad ttl or a process that is not running', async () => {
	const idMsg = '--id must be letters, digits, dots, dashes or underscores, 64 at most.';
	const unitsMsg = '--units must be at most 40 unit ids, separated by commas.';
	const cases = [
		[{}, '--label must say who the agent is.'],
		[{ label: 'A', id: '../x' }, idMsg],
		[{ label: 'A', ttl: '0' }, '--ttl must be a whole number from 1 to 86400.'],
		[{ label: 'A', units: 'Bad Unit' }, unitsMsg],
		[{ label: 'x'.repeat(121) }, '--label must be one line of at most 120 characters.']
	] as const;
	for (const [input, msg] of cases) await rejects(() => service.register({ ...input }), msg);
	find.mockReturnValue({ exists: false, startedAt: null });
	await rejects(() => service.register({ label: 'A', pid: '4242' }), 'No process 4242 is running.');
	expect(find).toHaveBeenCalledWith(4242);
	expect(repo.used()).toBe(false);
	trace('register', 'register-refuses-bad-statements', { refused: cases.length + 1 });
});
test('A live named process is stored with when it started', async () => {
	const startedAt = 'Fri Nov 14 09:00:00 2026';
	find.mockReturnValueOnce({ exists: true, startedAt });
	const live = await service.register({ id: 'agent-2', label: 'Runner', pid: '4242' });
	expect(find).toHaveBeenCalledWith(4242);
	expect(live.registration).toMatchObject({ pid: 4242, processStartedAt: startedAt });
	const unknown = await service.register({ id: 'agent-3', label: 'Runner', pid: '4242' });
	expect(unknown.registration.processStartedAt).toBeNull();
	trace('register', 'register-records-the-named-process', live.registration);
});
test('Registering removes this checkout agents that said nothing for more than seven days', async () => {
	await seed('old', '2026-11-07T09:59:59.000Z');
	await seed('edge', '2026-11-07T10:00:00.000Z');
	await seed('ended', '2026-11-01T00:00:00.000Z', '2026-11-13T00:00:00.000Z');
	await service.register({ id: 'new', label: 'New' });
	expect(await repo.read('old')).toBeUndefined();
	for (const id of ['edge', 'ended', 'new']) expect(await repo.read(id)).toBeDefined();
	trace('register', 'register-forgets-agents-silent-for-a-week', ['edge', 'ended', 'new']);
});
test('A heartbeat updates task, loop and units when stated and keeps the rest', async () => {
	const reg = { id: 'agent-1', label: 'A', task: 'First', loop: 'impl', units: 'unit.a' };
	await service.register(reg);
	at(T05);
	const first = await service.heartbeat('agent-1', { task: 'Second' });
	const want = { at: T05, branch: 'feature/x', task: 'Second', loop: 'impl', units: ['unit.a'] };
	expect(first).toEqual(want);
	expect((await repo.read('agent-1'))?.beat).toEqual(first);
	const second = await service.heartbeat('agent-1', { units: 'unit.b' });
	expect(second).toMatchObject({ task: 'Second', units: ['unit.b'] });
	trace('heartbeat', 'heartbeat-replaces-stated-fields-only', second);
});
test('Unknown ids and ended agents are refused by heartbeat and finish', async () => {
	const notReg = 'missing is not registered in this repository.';
	const ended = 'a1 has finished; register again to go on working.';
	await rejects(() => service.heartbeat('missing', {}), notReg);
	await rejects(() => service.finish('missing', false), notReg);
	await rejects(() => service.heartbeat('../x', {}), '../x is not registered in this repository.');
	await service.register({ id: 'a1', label: 'A' });
	await service.finish('a1', false);
	await rejects(() => service.heartbeat('a1', {}), ended);
	await rejects(() => service.finish('a1', true), ended);
	await service.register({ id: 'a1', label: 'A' });
	const resumed = await service.heartbeat('a1', {});
	expect(resumed.branch).toBe('feature/x');
	trace('heartbeat', 'heartbeat-and-finish-refuse-unknown-or-ended-agents', resumed);
});
test('Finish stores a completed or failed end with a trimmed outcome', async () => {
	for (const id of ['ok', 'bad', 'blank', 'long']) await service.register({ id, label: id });
	at(T30);
	expect(await service.finish('ok', false, '  Done  ')).toBeUndefined();
	expect((await repo.read('ok'))?.end).toEqual({ at: T30, status: 'completed', outcome: 'Done' });
	await service.finish('bad', true);
	expect((await repo.read('bad'))?.end).toEqual({ at: T30, status: 'failed', outcome: null });
	await service.finish('blank', false, '   ');
	expect((await repo.read('blank'))?.end?.outcome).toBeNull();
	const tooLong = '--outcome must be one line of at most 200 characters.';
	await rejects(() => service.finish('long', false, 'x'.repeat(201)), tooLong);
	trace('finish', 'finish-writes-the-end-record', { ok: 'Done', bad: null });
});
test('A checkout nobody registered in reports never-used', async () => {
	const result = await service.roster();
	expect(result).toEqual({ tracking: 'never-used', working: null, unreadable: 0, roster: [] });
	trace('roster', 'roster-never-used-without-registry', result);
});
test('The roster lists working agents first with state, detail, expiry and unknown units', async () => {
	put(join(root, 'specification', 'units', 'unit.a.json'), '{}');
	const wReg = { id: 'a-work', label: 'A', ttl: '900', units: 'unit.a,unit.zzz', task: 'T' };
	await service.register(wReg);
	await service.register({ id: 'b-stale', label: 'B', ttl: '60' });
	await service.register({ id: 'c-done', label: 'C' });
	at(T05);
	await service.heartbeat('a-work', {});
	await service.finish('c-done', false, 'All done');
	at(T('06:00'));
	const roster = await service.roster();
	expect(roster).toMatchObject({ tracking: 'available', working: 1, unreadable: 0 });
	expect(ids(roster)).toEqual(['a-work', 'b-stale', 'c-done']);
	const w1 = { state: 'working', detail: `Last heartbeat at ${T05}`, heartbeatAt: T05 };
	const w2 = { expiresAt: T('20:00'), worktree: basename(root), branch: 'feature/x', task: 'T' };
	const w3 = { units: ['unit.a', 'unit.zzz'], unknownUnits: ['unit.zzz'] };
	expect(roster.roster[0]).toMatchObject({ ...w1, ...w2, ...w3 });
	const staleDetail = `No heartbeat since ${T0}; it allowed 60 seconds between heartbeats`;
	expect(roster.roster[1]).toMatchObject({ state: 'stale', detail: staleDetail });
	const done = { state: 'completed', detail: `Finished at ${T05}`, finishedAt: T05 };
	expect(roster.roster[2]).toMatchObject({ ...done, outcome: 'All done' });
	trace('roster', 'roster-orders-working-first-and-describes-each-agent', roster);
});
test('Agents that are not working are hidden after a day, damaged registrations are counted', async () => {
	await service.register({ id: 'a-work', label: 'A', ttl: '900' });
	await service.register({ id: 'c-done', label: 'C' });
	at(T05);
	await service.heartbeat('a-work', {});
	await service.finish('c-done', false);
	put(join(root, '.cache', 'harness', 'agents', 'bad', 'registration.json'), 'not json');
	at('2026-11-15T10:04:59.000Z');
	const before = await service.roster();
	expect(before).toMatchObject({ unreadable: 1, working: 0 });
	expect(ids(before)).toEqual(['a-work', 'c-done']);
	at('2026-11-15T10:05:01.000Z');
	const after = await service.roster();
	expect(after).toEqual({ tracking: 'available', working: 0, unreadable: 1, roster: [] });
	trace('roster', 'roster-hides-stopped-agents-after-a-day-and-counts-unreadable', after);
});
test('Agents from every checkout are listed, and a vanished process is gone', async () => {
	const other = mkDir();
	const both = [co(root, 'main'), co(other, 'feature/y', false)];
	find.mockReturnValueOnce({ exists: true, startedAt: 'S1' });
	const primary = new AgentActivityService(root, both);
	await primary.register({ id: 'g1', label: 'Gone', pid: '4242' });
	await new AgentActivityService(other, both).register({ id: 'o1', label: 'Other' });
	find.mockReturnValue({ exists: false, startedAt: null });
	const roster = await primary.roster();
	expect(ids(roster)).toEqual(['o1', 'g1']);
	const o1 = { worktree: basename(other), branch: 'feature/y', state: 'working' };
	const g1 = { state: 'gone', detail: 'Its process 4242 ended without saying it finished' };
	expect(roster.roster[0]).toMatchObject(o1);
	expect(roster.roster[1]).toMatchObject(g1);
	trace('roster', 'roster-spans-all-checkouts-and-reports-gone-processes', roster);
});
