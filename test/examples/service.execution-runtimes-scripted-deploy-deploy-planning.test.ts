import { afterEach, beforeEach, test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { ExpectedCliError } from '../../src/core/development-tooling/errors';
import { hash } from '../../src/core/execution-runtimes/scripted-deploy/contracts';
import { DeployPlanning } from '../../src/services/execution-runtimes/scripted-deploy/DeployPlanning';
type Env = 'staging' | 'preprod' | 'prod';
type Req = Parameters<DeployPlanning['plan']>[0];
const m = vi.hoisted(() => ({
	assertObservation: vi.fn(),
	assertTargetProfile: vi.fn(),
	parityReport: vi.fn(),
	sameVersion: vi.fn(),
	verifySignoff: vi.fn(),
	validateSource: vi.fn(),
	manifestDigest: vi.fn()
}));
vi.mock('../../src/core/execution-runtimes/scripted-deploy/parity', () => m);
vi.mock('../../src/core/execution-runtimes/scripted-deploy/proofs', () => m);
vi.mock('../../src/core/execution-runtimes/scripted-deploy/sourceInputs', () => m);
vi.mock('../../src/validators/execution-runtimes/DeployManifestValidator', () => m);
const T = 1_800_000_000_000;
const D = 'manifest-digest';
const P = 'parity-digest';
const uid = 'service.execution-runtimes-scripted-deploy-deploy-planning';
const tg = (e: string) => ({ id: `${e}-target` });
const targets = { staging: tg('staging'), preprod: tg('preprod'), prod: tg('prod') };
const two = { staging: targets.staging, prod: targets.prod };
const config = { item: 'abc123', targets };
const registry = { keys: 'registry' };
const release = { id: 'rel-1', project: 'proj', source: 'rel-src' } as never;
const live = (e: Env, version = `v-${e}`) =>
	Object.assign(
		{ target: `${e}-target`, version, source: `src-${e}`, artifact: `art-${e}` },
		{ observedAt: T, profile: { name: e } }
	);
const allObs = () => ({ staging: live('staging'), preprod: live('preprod'), prod: live('prod') });
const obsR = (e: Env, v?: string) => ({ observed: live(e, v) });
let journals: Record<string, unknown> = {};
const broker = { inspect: vi.fn(async (_p: string, e: Env) => live(e)) };
const store = { get: vi.fn((id: string) => journals[id]) };
const c0 = (t: object) =>
	({ config: { item: 'abc123', targets: t }, project: 'proj', registry }) as never;
const mk = (t: object = targets) => new DeployPlanning(c0(t), store as never, broker as never);
const meta = { unitId: uid, symbol: 'DeployPlanning', evidence: 'examples-cases' };
const rec = (state: string, output: unknown) => {
	const cases = [{ name: state, input: state, output }];
	recordExampleCases({ ...meta, state, file: `${state}.json` }, cases);
};
const noCall = (...fns: unknown[]) => fns.forEach((fn) => expect(fn).not.toHaveBeenCalled());
const cliErr = (msg: string) => new ExpectedCliError(msg);
const fail = (msg: string) => () => {
	throw cliErr(msg);
};
const rejectCli = (p: Promise<unknown>, msg: string) => expect(p).rejects.toThrow(cliErr(msg));
const checkBad = async (id: string, req: Req, [msg, guard]: [string, unknown], list: unknown[]) => {
	for (const v of list) {
		journals[id] = v;
		await rejectCli(mk().plan(req), msg);
		noCall(guard);
	}
};
const sig = { signer: 'owner', value: 'sig' };
const p0 = { id: 'plan-stg', project: 'proj', environment: 'staging', release: { id: 'rel-1' } };
const s0 = { result: obsR('staging'), signoff: sig };
const pRec = (p = {}, o = {}) => ({ ...s0, plan: { ...p0, ...p }, ...o });
const r0 = { project: 'proj', release, target: 'prod-target', previous: live('prod', 'v-old') };
const rb = (p = {}, o = {}) => ({ plan: { ...r0, ...p }, result: obsR('prod'), ...o });
beforeEach(() => {
	vi.useFakeTimers().setSystemTime(T);
	Object.values(m).forEach((fn) => fn.mockReset());
	m.parityReport.mockReturnValue({ digest: P, blocked: false });
	m.sameVersion.mockImplementation((a, b) => a.version === b.version);
	m.validateSource.mockResolvedValue(undefined);
	m.manifestDigest.mockReturnValue(D);
	journals = {};
	broker.inspect.mockReset().mockImplementation(async (_p: string, e: Env) => live(e));
	store.get.mockReset().mockImplementation((id: string) => journals[id]);
});
afterEach(() => vi.useRealTimers());
test('A staging deploy inspects every configured environment and builds an unsigned plan with no predecessor', async () => {
	const { plan: p, parity, source } = await mk().plan({ environment: 'staging', release });
	expect(broker.inspect).toHaveBeenCalledTimes(3);
	for (const e of ['staging', 'preprod', 'prod'] as const) {
		expect(broker.inspect).toHaveBeenCalledWith('proj', e, D);
		expect(m.assertObservation).toHaveBeenCalledWith(targets[e].id, live(e));
	}
	expect(m.parityReport).toHaveBeenCalledWith(config, allObs(), { release, target: 'staging' });
	expect(parity).toEqual({ digest: P, blocked: false });
	expect(source).toBe('rel-src');
	expect(p.id).toMatch(/^[0-9a-f-]{36}$/);
	expect([p.project, p.environment, p.action]).toEqual(['proj', 'staging', 'deploy']);
	expect([p.target, p.release, p.previous]).toEqual(['staging-target', release, live('staging')]);
	expect([p.restore, p.predecessor, p.signoff, p.item]).toEqual([null, null, null, 'abc123']);
	expect([p.parity, p.manifest, p.createdAt]).toEqual([P, D, T]);
	noCall(m.validateSource, store.get);
	rec('plans-a-staging-deploy-from-fresh-inventory', p);
});
test('An environment that the trusted project manifest does not declare is refused before any inspection', async () => {
	const msg = 'Environment is absent from the trusted project manifest.';
	await rejectCli(mk(two).plan({ environment: 'preprod', release }), msg);
	noCall(broker.inspect, m.manifestDigest, m.validateSource, store.get);
	rec('rejects-an-environment-missing-from-the-manifest', 'refused');
});
test('A requested source is validated against the project config and its failure stops planning', async () => {
	const p = mk();
	const srcA = 'a'.repeat(40);
	const res = await p.plan({ environment: 'staging', release: null, source: srcA });
	expect(m.validateSource).toHaveBeenCalledWith(config, srcA);
	const vOrd = m.validateSource.mock.invocationCallOrder[0];
	expect(vOrd).toBeLessThan(broker.inspect.mock.invocationCallOrder[0]);
	expect(res.source).toBe(srcA);
	vi.clearAllMocks();
	m.validateSource.mockRejectedValueOnce(new Error('bad source'));
	const req2: Req = { environment: 'staging', release: null, source: 'b'.repeat(40) };
	await expect(p.plan(req2)).rejects.toThrow('bad source');
	noCall(broker.inspect);
	rec('validates-an-explicit-source-before-inspecting', res.source);
});
test('inventory skips undeclared environments and fails when an observation is rejected', async () => {
	const res = await mk(two).inventory(D);
	expect([Object.keys(res), res.staging]).toEqual([['staging', 'prod'], live('staging')]);
	expect(broker.inspect.mock.calls).toEqual([
		['proj', 'staging', D],
		['proj', 'prod', D]
	]);
	m.assertObservation.mockImplementationOnce(fail('Deployment inspection is stale.'));
	await rejectCli(mk().inventory(D), 'Deployment inspection is stale.');
	broker.inspect.mockRejectedValueOnce(new Error('docker down'));
	await expect(mk().inventory(D)).rejects.toThrow('docker down');
	rec('inventory-only-inspects-declared-environments', Object.keys(res));
});
test('predecessor returns null for a staging deploy and for any rollback, without reading the store', () => {
	const p = mk();
	const obs = allObs() as never;
	expect(p.predecessor({ environment: 'staging', release }, obs)).toBeNull();
	expect(p.predecessor({ environment: 'prod', release: null, rollback: 'rec-1' }, obs)).toBeNull();
	expect(p.predecessor({ environment: 'preprod', release, rollback: 'rec-1' }, obs)).toBeNull();
	noCall(store.get, m.verifySignoff);
	rec('staging-and-rollback-plans-have-no-predecessor', null);
});
test('Promoting without a release, a --from record or an observation of the lower environment is refused with its name', () => {
	const p = mk();
	const obs = { staging: live('staging'), preprod: live('preprod') };
	const call = (req: Req, o: object) => () => p.predecessor(req, o);
	const check = (env: Env, lower: Env, miss: object) => {
		const err = cliErr(`An exact signed ${lower} deployment is required.`);
		expect(call({ environment: env, release: null, from: 'rec-1' }, obs)).toThrow(err);
		expect(call({ environment: env, release, from: undefined }, obs)).toThrow(err);
		expect(call({ environment: env, release, from: 'rec-1' }, miss)).toThrow(err);
	};
	check('preprod', 'staging', { preprod: obs.preprod });
	check('prod', 'preprod', { staging: obs.staging });
	noCall(store.get);
	rec('promotion-needs-an-exact-signed-lower-environment-deployment', 'refused');
});
test('A signed record for the same project, lower environment and release that is still routed becomes the plan predecessor', async () => {
	const record = (journals['rec-1'] = pRec());
	const res = await mk().plan({ environment: 'preprod', release, from: 'rec-1' });
	expect(store.get).toHaveBeenCalledWith('rec-1');
	expect(m.verifySignoff).toHaveBeenCalledWith(record, sig, registry);
	expect([res.plan.predecessor, res.plan.signoff]).toEqual(['plan-stg', hash(sig as never)]);
	expect(m.parityReport).toHaveBeenCalledWith(config, allObs(), { release, target: 'preprod' });
	journals['rec-2'] = pRec({ id: 'plan-pre', environment: 'preprod' }, { result: obsR('preprod') });
	const prodRes = await mk().plan({ environment: 'prod', release, from: 'rec-2' });
	expect(prodRes.plan.predecessor).toBe('plan-pre');
	rec('promotion-accepts-a-matching-signed-predecessor', res.plan.predecessor);
});
test('A predecessor for another project, environment, release, unsigned, unfinished or no longer routed is refused', async () => {
	const req: Req = { environment: 'preprod', release, from: 'rec-1' };
	const msg = 'The signed predecessor is for another release or is no longer routed.';
	const p1 = [{ project: 'other' }, { environment: 'preprod' }, { release: { id: 'rel-2' } }];
	const o1 = [{ result: undefined }, { signoff: undefined }, { result: obsR('staging', 'v-old') }];
	const bad = [...p1.map((x) => pRec(x)), pRec({ release: undefined })];
	await checkBad('rec-1', req, [msg, m.verifySignoff], [...bad, ...o1.map((x) => pRec({}, x))]);
	journals['rec-1'] = pRec();
	m.verifySignoff.mockImplementationOnce(fail('Signoff is invalid.'));
	await rejectCli(mk().plan(req), 'Signoff is invalid.');
	rec('promotion-rejects-a-stale-or-foreign-predecessor', 7);
});
test('A rollback plan restores the observation the recorded deploy replaced, if that deploy is still the live one', async () => {
	const prev = live('prod', 'v-old');
	journals['rec-9'] = rb({ previous: prev });
	const res = await mk().plan({ environment: 'prod', release: null, rollback: 'rec-9' });
	const p = res.plan;
	expect([p.action, p.environment, p.target]).toEqual(['rollback', 'prod', 'prod-target']);
	expect([p.release, p.previous, p.restore]).toEqual([null, live('prod'), prev]);
	expect([p.predecessor, p.signoff, res.source]).toEqual([null, null, 'src-prod']);
	expect(m.assertTargetProfile.mock.calls).toEqual([[prev.profile, live('prod')]]);
	expect(m.parityReport).toHaveBeenCalledWith(config, allObs(), undefined);
	expect(store.get.mock.calls).toEqual([['rec-9']]);
	rec('rollback-restores-the-previous-observation-of-a-routed-release', p.restore);
});
test('A rollback record for another project, target or version, or unfinished or not different, is refused', async () => {
	const req: Req = { environment: 'prod', release: null, rollback: 'rec-9' };
	const msg = 'Rollback source does not match the currently routed release.';
	const p1 = [{ project: 'other' }, { release: null }, { target: 'staging-target' }];
	const o1 = [{ result: undefined }, { result: obsR('prod', 'v-other') }];
	const bad = [...p1.map((x) => rb(x)), rb({ previous: live('prod', 'v-prod') })];
	await checkBad('rec-9', req, [msg, m.assertTargetProfile], [...bad, ...o1.map((x) => rb({}, x))]);
	journals['rec-9'] = rb();
	const drift = 'Live deployment profile drifted after planning.';
	m.assertTargetProfile.mockImplementationOnce(fail(drift));
	await rejectCli(mk().plan(req), drift);
	rec('rollback-refuses-a-record-that-is-not-the-live-release', 6);
});
test('The source to build from is the release source, else the requested source, else the restore source, else null', async () => {
	const p = mk();
	journals['rec-9'] = rb();
	const s = async (r: Req) => (await p.plan(r)).source;
	const r1 = await s({ environment: 'staging', release, source: 'req-src' });
	const r2 = await s({ environment: 'staging', release: null, source: 'req-src' });
	const r3 = await s({ environment: 'prod', release: null, rollback: 'rec-9' });
	const r4 = await s({ environment: 'staging', release: null });
	const r5 = await s({ environment: 'prod', release: null, rollback: 'rec-9', source: 'req-src' });
	expect([r1, r2, r3, r4, r5]).toEqual(['rel-src', 'req-src', 'src-prod', null, 'req-src']);
	rec('plan-source-prefers-release-then-request-then-restore', 5);
});
