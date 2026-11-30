import { test, vi } from 'vitest';
import { VaultLeaseKeeperService } from '../../src/services/accounts-access/VaultLeaseKeeperService';
import { VaultBrokerError } from '../../src/validators/accounts-access/VaultBrokerError';
import { recordExampleCases } from '../support/recordExampleCases';
import { expect } from '../verificationExpect';

type Ev = 'connect' | 'activity' | 'disconnect' | 'tick';
const [S, R] = ['claude-b9e3w0', '/recipes/'];
const [A32, F32, E64] = ['a'.repeat(32), 'f'.repeat(32), 'e'.repeat(64)];
const T = { id: 't1' } as never;
const TD = { logout: R + 'logout.sh', revoke: R + 'revoke.sh', securityLog: R + 'log.sh' };
const NO_TD = { logout: null, revoke: null, securityLog: null };
const B1 = { item: 'b9e3w0', site: 'example-console', action: 'read-roster', host: 'mb2' };
const BASE = { ...B1, request: A32, method: 'browser', recipeDigest: E64 };
const d = (reason: string) => ({ allowed: false, reason });
const rec = (state: string, input: unknown, output?: unknown, error?: string) => {
	const u = 'service.accounts-access-vault-lease-keeper';
	const m = { unitId: u, symbol: 'VaultLeaseKeeperService', state, evidence: 'examples-cases' };
	const row = error ? { name: state, input, error } : { name: state, input, output };
	recordExampleCases({ ...m, file: `${state}.json` }, [row]);
};
function fx(opts: { uid?: number | null; method?: string; seq?: boolean } = {}) {
	const clock = { now: 1_800_000_000_000 };
	const recipe = { site: B1.site, revision: 3, digest: E64 };
	const method = opts.method ?? 'browser';
	const input = { ...B1, session: S, method, recipe, leaseMs: 900_000 };
	let n = 0;
	const uid = opts.uid === undefined ? 501 : opts.uid;
	const delivered = vi.fn(() => ({ id: opts.seq ? String(++n).repeat(32) : A32, uid, input }));
	const append = vi.fn();
	const [b, a] = [{ delivered } as never, { append } as never];
	const k = new VaultLeaseKeeperService(b, a, '/run/vault', () => clock.now);
	return { clock, delivered, append, k };
}
const withLease = (td = TD) => {
	const f = fx();
	return { ...f, lease: f.k.issue(T, 501, td).lease };
};
const withAttach = () => {
	const f = withLease();
	return { ...f, token: f.k.attach(f.lease, S, 501).headers.Authorization.slice(7) };
};
function err(fn: () => unknown, status: number, message: string) {
	let caught: unknown;
	try {
		fn();
	} catch (e) {
		caught = e;
	}
	expect(caught).toBeInstanceOf(VaultBrokerError);
	expect(caught).toMatchObject({ status, message });
}
const evs = (k: VaultLeaseKeeperService, l: string, ts: Ev[]) => ts.map((t) => k.relayEvent(l, t));

test('Issuing a lease returns its id, claim deadline and expiry, and audits it', () => {
	const { clock, delivered, append, k } = fx();
	const out = k.issue(T, 501, TD);
	expect(delivered).toHaveBeenCalledWith(T, 501);
	expect(out.lease).toMatch(/^[0-9a-f]{32}$/);
	expect(out).toMatchObject({ claimBy: clock.now + 60_000, expiresAt: clock.now + 900_000 });
	expect(append).toHaveBeenCalledWith({ ...BASE, lease: out.lease }, 'lease');
	expect(k.relaySocketPath(out.lease)).toBe(`/run/vault/${out.lease}/cdp.sock`);
	expect(k.relaySessionUid(out.lease)).toBe(501);
	rec('issue-returns-lease-claim-and-expiry', { uid: 501 }, out);
});
test('A request that already has a lease cannot get another', () => {
	const { append, k } = withLease();
	const msg = 'This request already has a lease.';
	err(() => k.issue(T, 501, TD), 409, msg);
	expect(append).toHaveBeenCalledTimes(1);
	rec('issue-rejects-second-lease-for-same-request', { request: A32 }, undefined, msg);
});
test('A request without a kernel-verified session user cannot get a CDP lease', () => {
	const { append, k } = fx({ uid: null });
	const msg = 'A CDP lease needs the kernel-verified session user.';
	err(() => k.issue(T, null, TD), 403, msg);
	expect(append).not.toHaveBeenCalled();
	rec('issue-rejects-request-without-verified-uid', { uid: null }, undefined, msg);
});
test('The owning session attaches once and receives the socket endpoint and a one-time bearer token', () => {
	const { clock, append, k, lease } = withLease();
	const a = k.attach(lease, S, 501);
	expect(a.endpoint).toBe(`ws+unix:///run/vault/${lease}/cdp.sock:/devtools/browser`);
	expect(a.headers.Authorization).toMatch(/^Bearer [A-Za-z0-9_-]{43}$/);
	expect(a.expiresAt).toBe(clock.now + 900_000);
	expect(append).toHaveBeenLastCalledWith({ ...BASE, lease }, 'attach');
	err(
		() => k.attach(lease, S, 501),
		409,
		'The lease is already attached; reconnect with its token.'
	);
	rec('attach-returns-endpoint-bearer-token-and-audits', { session: S }, { endpoint: a.endpoint });
});
test("Attach, and finish, answer 'Lease not found.' for an unknown lease, another session or another user", () => {
	const { k, lease } = withLease();
	const msg = 'Lease not found.';
	err(() => k.attach(F32, S, 501), 404, msg);
	err(() => k.attach(lease, 'claude-other', 501), 404, msg);
	err(() => k.attach(lease, S, 502), 404, msg);
	err(() => k.attach(lease, S, null), 404, msg);
	err(() => k.finish(lease, 'claude-other', 501), 404, msg);
	expect(k.attach(lease, S, 501).endpoint).toContain(lease);
	rec('attach-hides-lease-from-other-sessions-and-users', { session: 'other' }, undefined, msg);
});
test('Attaching after the 60 second claim window is refused and the lease ends unclaimed', () => {
	const { clock, k, lease } = withLease();
	clock.now += 60_000;
	err(() => k.attach(lease, S, 501), 409, 'The lease has ended (unclaimed).');
	const ended = k.sweep();
	expect([ended.length, ended[0]?.lease, ended[0]?.ended]).toEqual([1, lease, 'unclaimed']);
	rec('attach-after-claim-deadline-refuses-and-ends-lease', { ms: 60_000 }, { ended: 'unclaimed' });
});
test('The relay admits only the requesting user presenting the attached token', () => {
	const { clock, k, lease } = withLease();
	const noAtt = d('The lease is not attached.');
	expect([k.admit(F32, 501, 'x'), k.admit(lease, 501, 'x')]).toEqual([noAtt, noAtt]);
	const token = k.attach(lease, S, 501).headers.Authorization.slice(7);
	const badUid = d('Only the requesting session user may connect.');
	expect(k.admit(lease, 501, token)).toEqual({ allowed: true });
	expect(k.admit(lease, 501, 'wrong')).toEqual(d('The handoff token is wrong.'));
	expect([k.admit(lease, 502, token), k.admit(lease, null, token)]).toEqual([badUid, badUid]);
	clock.now += 900_000;
	expect(k.admit(lease, 501, token)).toEqual(d('The lease has ended.'));
	rec('admit-checks-attachment-user-and-token', { uid: 501 }, { allowed: true });
});
test('A connected lease refuses a second CDP connection until it disconnects', () => {
	const { k, lease, token } = withAttach();
	expect(k.relayEvent(lease, 'connect')).toBe(true);
	expect(k.admit(lease, 501, token)).toEqual(d('CDP is already connected.'));
	expect(k.relayEvent(lease, 'disconnect')).toBe(true);
	expect(k.admit(lease, 501, token)).toEqual({ allowed: true });
	rec('admit-refuses-second-connection-while-connected', { ev: 'connect' }, { allowed: true });
});
test('After three reconnects the relay refuses further connections', () => {
	const { k, lease, token } = withAttach();
	for (let i = 0; i < 4; i++)
		expect(evs(k, lease, ['connect', 'disconnect'])).toEqual([true, true]);
	const out = k.admit(lease, 501, token);
	expect(out).toEqual(d('The reconnect limit was reached.'));
	rec('admit-refuses-after-reconnect-limit', { cycles: 4 }, out);
});
test('Relay socket and user lookups refuse an unknown lease', () => {
	const { k } = fx();
	err(() => k.relaySocketPath(F32), 409, 'Lease not found.');
	err(() => k.relaySessionUid(F32), 409, 'Lease not found.');
	expect(k.relayEvent(F32, 'tick')).toBe(false);
	rec('relay-lookups-fail-for-unknown-lease', { lease: F32 }, undefined, 'Lease not found.');
});
test('Relay events other than tick are ignored until the lease is attached', () => {
	const { clock, k, lease } = withLease();
	expect(evs(k, lease, ['connect', 'activity', 'disconnect', 'tick'])).toEqual([
		false,
		false,
		false,
		true
	]);
	k.attach(lease, S, 501);
	expect(evs(k, lease, ['activity', 'connect', 'activity'])).toEqual([false, true, true]);
	clock.now += 300_000;
	expect(k.relayEvent(lease, 'activity')).toBe(false);
	rec('relay-event-needs-attachment-except-tick', { idleMs: 300_000 }, { afterIdle: false });
});
test('Finishing a browser lease returns the full ordered teardown plan once', () => {
	const { clock, append, k, lease } = withLease();
	clock.now += 10_000;
	const ended = k.finish(lease, S, 501);
	const [at, by, from] = [clock.now, clock.now + 120_000, clock.now - 10_000];
	const teardown = [
		{ step: 'close-cdp-endpoint', by },
		{ step: 'provider-logout', path: '/recipes/logout.sh', by },
		{ step: 'revoke-sessions', via: '/recipes/revoke.sh', by },
		{ step: 'remove-container', by },
		{ step: 'verify-removal', by },
		{ step: 'security-log', source: '/recipes/log.sh', at, from },
		{ step: 'security-log', source: '/recipes/log.sh', at: at + 900_000, from }
	];
	expect(ended).toEqual({ lease, ended: 'finished', teardown });
	expect(append).toHaveBeenLastCalledWith({ ...BASE, lease, cause: 'finished' }, 'lease-end');
	err(() => k.finish(lease, S, 501), 409, 'The lease has ended (finished).');
	expect(append.mock.calls.filter(([, kind]) => kind === 'lease-end')).toHaveLength(1);
	rec('finish-plans-browser-teardown-once', { method: 'browser' }, ended);
});
test('A recipe without a logout script or a security log gets a shorter plan with an unverifiable flag', () => {
	const b = withLease(NO_TD);
	const reason = 'The recipe has no security log source.';
	const by = b.clock.now + 120_000;
	expect(b.k.finish(b.lease, S, 501).teardown).toEqual([
		{ step: 'close-cdp-endpoint', by },
		{ step: 'remove-container', by },
		{ step: 'verify-removal', by },
		{ step: 'flag-unverifiable', reason, at: b.clock.now }
	]);
	const o = fx({ method: 'oauth-device' });
	const oEnd = o.k.finish(o.k.issue(T, 501, NO_TD).lease, S, 501);
	expect(oEnd.teardown).toEqual([
		{ step: 'close-cdp-endpoint', by: o.clock.now + 120_000 },
		{ step: 'flag-unverifiable', reason, at: o.clock.now }
	]);
	rec('finish-plan-without-logout-or-security-log', { method: 'oauth-device' }, oEnd.teardown);
});
test('Sweep returns the teardown plan of each lease whose time limit passed, once', () => {
	const { clock, k } = fx({ seq: true });
	const ids = [k.issue(T, 501, TD).lease, k.issue(T, 501, TD).lease];
	ids.forEach((id) => (k.attach(id, S, 501), k.relayEvent(id, 'connect')));
	expect(k.sweep()).toEqual([]);
	clock.now += 300_000;
	const swept = k.sweep();
	expect([swept.length, swept.every((e) => e.ended === 'idle'), k.sweep()]).toEqual([2, true, []]);
	expect(new Set(swept.map((e) => e.lease))).toEqual(new Set(ids));
	const close = { step: 'close-cdp-endpoint', by: clock.now + 120_000 };
	expect(swept.map((e) => e.teardown[0])).toEqual([close, close]);
	const e = withAttach();
	e.k.relayEvent(e.lease, 'connect');
	e.clock.now += 900_000;
	expect(e.k.sweep().map((x) => x.ended)).toEqual(['expired']);
	rec('sweep-ends-expired-idle-and-unclaimed-leases-once', { idleMs: 300_000 }, { n: 2 });
});
