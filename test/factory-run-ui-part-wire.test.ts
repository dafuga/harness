import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import {
	bindUiPartTester,
	runBoundUiPartTesterWithDeps
} from '../src/commands/development-tooling/factory-command/factoryRunUiPartTester';
import {
	formatUiPartRemoteFailure,
	parseUiPartRemoteArgs,
	runUiPartRemoteStage
} from '../src/commands/development-tooling/factory-command/factoryRunUiPartRemote';
import { createTrackerUiPartRunner } from '../src/commands/development-tooling/factory-command/factoryRunUiPartLocalRunner';
import { digestOf, transportFixture, transportTarget } from './support/uiPartTransportFixture';
import { configureTestProfile } from './support/uiPartTesterRepo';
import {
	fakeWireTesterSpy,
	fakeWireTransportRunner,
	plantWireSiblings,
	stageWireRemote,
	wireRemoteCall,
	wireRemoteStageDir
} from './support/uiPartWireFixture';
import { createTempDirectory } from './support/temporary';

const { host } = vi.hoisted(() => ({ host: vi.fn() }));
vi.mock('node:os', async (original) => ({
	...(await original<object>()),
	homedir: () => join(root, 'profile'),
	hostname: host
}));

const remoteFailed = { code: 'UI_PART_TRANSPORT_FAILED' };
const reviewFailed = { code: 'PART_REVIEW_FAILED' };
let root: string, out: string, remoteHome: string;
beforeEach(async () => {
	vi.clearAllMocks();
	root = await createTempDirectory('ui-part-wire-');
	remoteHome = join(root, 'remote-home');
	out = join(root, 'run');
	mkdirSync(out, { recursive: true });
	host.mockReturnValue('primary-dev-host');
});
afterEach(() => rmSync(root, { recursive: true, force: true }));
function expectSiblings(entries: readonly (readonly [string, string])[]) {
	for (const [path, text] of entries) expect(readFileSync(path, 'utf8')).toBe(text);
}
const boundBag = () =>
	bindUiPartTester({ part: 'Header', target: transportTarget }, { ...transportFixture() });

test('primary bound tester routes over remote transport and copies verified proof back', async () => {
	const siblings = plantWireSiblings(remoteHome);
	const tester = fakeWireTesterSpy();
	const calls: string[][] = [];
	const bag = transportFixture();
	const withPlanPath = {
		...bag,
		planPath: 'output/build-plans/pages/HubTasksPage/plan.json',
		visualFixture: { part: 'Header', state: 'populated', props: { title: 'Hi' } },
		state: 'populated',
		projectId: 'test-hub'
	};
	const result = await runBoundUiPartTesterWithDeps(
		root,
		bindUiPartTester({ part: 'Header', target: transportTarget }, withPlanPath),
		out,
		{
			runner: fakeWireTransportRunner(remoteHome, root, tester, calls),
			env: {}
		}
	);
	expect(result).toMatchObject({
		ok: true,
		passed: true,
		part: 'Header',
		target: transportTarget,
		planSha256: bag.planSha256,
		codeSha256: digestOf(bag['ui-part-code'])
	});
	expect(tester).toHaveBeenCalledOnce();
	expect(tester.mock.calls[0]?.[1]).toMatchObject({
		planPath: 'output/build-plans/pages/HubTasksPage/plan.json'
	});
	expect(calls.map((argv) => argv[3])).toEqual(Array(6).fill('test-render-worker'));
	const shots = result.screenshots as { path: string; sha256: string }[];
	expect(shots).toHaveLength(2);
	for (const shot of shots) {
		expect(shot.path.startsWith(out)).toBe(true);
		expect(digestOf(readFileSync(shot.path))).toBe(shot.sha256);
	}
	const label = join(dirname(shots[0].path), 'Header.json');
	expect(JSON.parse(readFileSync(label, 'utf8'))).toMatchObject({ part: 'Header' });
	expectSiblings(siblings);
	expect(
		existsSync(wireRemoteStageDir(remoteHome, 'part-' + digestOf(bag['ui-part-code']).slice(0, 12)))
	).toBe(false);
});

test('render-host bound tester runs direct and never touches the transport runner', async () => {
	configureTestProfile(root);
	const runner = vi.fn(async () => ({ exitCode: 0, stdout: '', stderr: '' }));
	const direct = vi.fn(async () => ({ ok: true, passed: true }));
	await expect(
		runBoundUiPartTesterWithDeps(root, boundBag(), out, { runner, direct, env: {} })
	).resolves.toMatchObject({ ok: true });
	expect(direct).toHaveBeenCalledOnce();
	expect(runner).not.toHaveBeenCalled();
});

test('primary bound tester refuses META_API_KEY and tampered proof before any step', async () => {
	const runner = vi.fn(async () => ({ exitCode: 0, stdout: '', stderr: '' }));
	const bag = transportFixture();
	await expect(
		runBoundUiPartTesterWithDeps(root, boundBag(), out, { runner, env: { META_API_KEY: 'x' } })
	).rejects.toMatchObject(reviewFailed);
	const tampered = {
		...bag,
		'module-test-result': { ...bag['module-test-result'], codeSha256: 'c'.repeat(64) }
	};
	const boundBad = bindUiPartTester({ part: 'Header', target: transportTarget }, tampered);
	await expect(
		runBoundUiPartTesterWithDeps(root, boundBad, out, { runner, env: {} })
	).rejects.toMatchObject(reviewFailed);
	const bypass = bindUiPartTester(
		{ part: 'Header', target: transportTarget },
		{ ...bag, host: 'evil.example' }
	);
	await expect(
		runBoundUiPartTesterWithDeps(root, bypass, out, { runner, env: {} })
	).rejects.toMatchObject(reviewFailed);
	expect(runner).not.toHaveBeenCalled();
});

test('remote stage verifies every hash, writes result proof, siblings survive', async () => {
	configureTestProfile(root);
	const siblings = plantWireSiblings(remoteHome);
	const tester = fakeWireTesterSpy();
	const { dir, manifest } = stageWireRemote(root, remoteHome);
	const result = await wireRemoteCall(root, dir, manifest, tester);
	expect(result['codeSha256']).toBe(manifest.codeSha256);
	const written = JSON.parse(readFileSync(join(dir, 'out', 'result.json'), 'utf8'));
	expect(written).toMatchObject({ ok: true, passed: true, part: 'Header' });
	expect(written.screenshots[0].path).toMatch(/^part-[A-Za-z0-9]+\/1440\.png$/);
	expectSiblings(siblings);
});

test.each([
	['bundle bytes', (dir: string) => writeFileSync(join(dir, 'bundle.json'), '{}')],
	[
		'manifest digest',
		(dir: string) => {
			const m = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));
			m.codeSha256 = 'c'.repeat(64);
			writeFileSync(join(dir, 'manifest.json'), JSON.stringify(m));
		}
	],
	[
		'request judge row',
		(dir: string) => {
			const r = JSON.parse(readFileSync(join(dir, 'request.json'), 'utf8'));
			r['judge-rows'][0].content = 'Altered';
			writeFileSync(join(dir, 'request.json'), JSON.stringify(r));
		}
	]
])('remote stage refuses tampered %s before the tester runs', async (_name, tamper) => {
	configureTestProfile(root);
	const tester = fakeWireTesterSpy();
	const { dir, manifest } = stageWireRemote(root, remoteHome, tamper);
	await expect(wireRemoteCall(root, dir, manifest, tester)).rejects.toMatchObject(remoteFailed);
	expect(tester).not.toHaveBeenCalled();
});

test('remote stage refuses non-render hosts, keys and wrong CLI pins', async () => {
	const tester = fakeWireTesterSpy();
	const { dir, manifest } = stageWireRemote(root, remoteHome);
	await expect(wireRemoteCall(root, dir, manifest, tester)).rejects.toMatchObject(remoteFailed);
	configureTestProfile(root);
	const attempt = (extra: object) =>
		runUiPartRemoteStage({
			stageDir: dir,
			repoRoot: root,
			planCommit: manifest.planCommit,
			part: manifest.part,
			target: manifest.target,
			tester,
			env: {},
			...extra
		});
	await expect(attempt({ env: { META_API_KEY: 'x' } })).rejects.toMatchObject(remoteFailed);
	await expect(attempt({ planCommit: 'd'.repeat(40) })).rejects.toMatchObject(remoteFailed);
	expect(tester).not.toHaveBeenCalled();
});

test('tracker runner pins argv host, refuses delete flags, spawns without a shell', async () => {
	const exec = vi.fn(async () => ({ code: 0, stdout: Buffer.from('done'), stderr: '' }));
	const run = createTrackerUiPartRunner({ command: exec, env: { TRACKER_RUN_ID: '4127' } });
	const good = ['tracker', 'host-work', 'ssh', 'test-render-worker', '--', 'true'];
	await expect(run(good)).resolves.toEqual({ exitCode: 0, stdout: 'done', stderr: '' });
	expect(exec).toHaveBeenCalledWith(
		'tracker',
		good.slice(1),
		expect.objectContaining({
			env: { META_API_KEY: undefined, TRACKER_RUN_ID: '4127' }
		})
	);
	const evil = [...good];
	evil[3] = 'evil.example';
	await expect(run(evil)).rejects.toMatchObject(remoteFailed);
	await expect(run([...good, '--delete'])).rejects.toMatchObject(remoteFailed);
	expect(exec).toHaveBeenCalledOnce();
});

test('tracker runner requires positive integer TRACKER_RUN_ID and forwards only it, not unrelated credentials', async () => {
	const good = ['tracker', 'host-work', 'ssh', 'test-render-worker', '--', 'true'];
	const exec = vi.fn(async () => ({ code: 0, stdout: Buffer.from(''), stderr: '' }));
	for (const bad of [undefined, '', '0', '-4', 'abc', '4127.5', ' 4127 ']) {
		const run = createTrackerUiPartRunner({ command: exec, env: { TRACKER_RUN_ID: bad } });
		await expect(run(good)).rejects.toMatchObject({
			code: 'UI_PART_TRANSPORT_FAILED',
			message: expect.stringMatching(/TRACKER_RUN_ID/)
		});
	}
	expect(exec).not.toHaveBeenCalled();

	// Prove through real BoundedCommandAdapter that TRACKER_RUN_ID arrives and synthetic secrets do not.
	const { BoundedCommandAdapter } = await import(
		'../src/adapters/execution-runtimes/BoundedCommandAdapter'
	);
	const prevSecret = process.env.SYNTHETIC_UNRELATED_SECRET;
	const prevMeta = process.env.META_API_KEY;
	process.env.SYNTHETIC_UNRELATED_SECRET = 'secret-should-not-leak';
	process.env.META_API_KEY = 'meta-should-not-leak';
	try {
		const bounded = new BoundedCommandAdapter();
		const run = createTrackerUiPartRunner({
			env: { TRACKER_RUN_ID: '4127' },
			command: (_cmd, _args, opts) =>
				bounded.run(
					process.execPath,
					[
						'-e',
						'process.stdout.write(JSON.stringify({ runId: process.env.TRACKER_RUN_ID ?? null, secret: process.env.SYNTHETIC_UNRELATED_SECRET ?? null, meta: process.env.META_API_KEY ?? null }))'
					],
					opts
				)
		});
		const res = await run(good);
		expect(res.exitCode).toBe(0);
		expect(JSON.parse(res.stdout)).toEqual({ runId: '4127', secret: null, meta: null });
	} finally {
		if (prevSecret === undefined) delete process.env.SYNTHETIC_UNRELATED_SECRET;
		else process.env.SYNTHETIC_UNRELATED_SECRET = prevSecret;
		if (prevMeta === undefined) delete process.env.META_API_KEY;
		else process.env.META_API_KEY = prevMeta;
	}
});

test.each(['input', 'proof', 'bundle', 'compile', 'render'] as const)(
	'formatUiPartRemoteFailure reports tester stage %s and a short redacted reason',
	(stage) => {
		const secret = 'Bearer secret-remote-token-1234567890';
		const err = Object.assign(new Error(`check failed (${secret})`), {
			code: 'PART_REVIEW_FAILED',
			stage
		});
		const line = formatUiPartRemoteFailure(err);
		expect(line).toContain(`[stage=${stage}]`);
		expect(line).toContain('check failed');
		expect(line).not.toContain(secret);
	}
);

test('parseUiPartRemoteArgs and runUiPartRemoteStage enforce exact ${runId}-${attemptId} when attemptId is passed', async () => {
	const attemptId = 'a1b2c3d4e5f6';
	const parsed = parseUiPartRemoteArgs([
		'--stage', '/tmp/x', '--plan-commit', 'a'.repeat(40), '--part', 'P', '--target', 'src/P.svelte',
		'--attempt-id', attemptId
	]);
	expect(parsed.attemptId).toBe(attemptId);
	expect(() =>
		parseUiPartRemoteArgs([
			'--stage', '/tmp/x', '--plan-commit', 'a'.repeat(40), '--part', 'P', '--target', 'src/P.svelte',
			'--attempt-id', '../bad'
		])
	).toThrow(/attempt id refused/i);

	const { dir: baseStage, manifest } = stageWireRemote(root, remoteHome);
	const remoteStage = `${baseStage}-${attemptId}`;
	renameSync(baseStage, remoteStage);
	const input = transportFixture();
	const repoRoot = root;
	// Without attemptId, ${runId}-${attemptId} must be refused (guard not loosened!)
	await expect(
		runUiPartRemoteStage({
			stageDir: remoteStage,
			repoRoot,
			planCommit: input.planCommit,
			part: input.part,
			target: input.target,
			isTesterHost: () => true,
			tester: async () => ({ ok: true, passed: true })
		})
	).rejects.toThrow(/Stage run id mismatch/i);
	// With wrong attemptId, refused
	await expect(
		runUiPartRemoteStage({
			stageDir: remoteStage,
			repoRoot,
			planCommit: input.planCommit,
			part: input.part,
			target: input.target,
			attemptId: 'ffffffffffff',
			isTesterHost: () => true,
			tester: async () => ({ ok: true, passed: true })
		})
	).rejects.toThrow(/Stage run id mismatch/i);
	// With matching attemptId, accepted!
	expect(manifest.runId).toMatch(/^part-[a-f0-9]{12}$/);
	const out = await runUiPartRemoteStage({
		stageDir: remoteStage,
		repoRoot,
		planCommit: input.planCommit,
		part: input.part,
		target: input.target,
		attemptId,
		isTesterHost: () => true,
		tester: fakeWireTesterSpy()
	});
	expect(out.ok).toBe(true);
});
