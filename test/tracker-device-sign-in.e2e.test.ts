import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import { expect, test } from 'vitest';
import { TrackerSyncAuthService } from '../src/services/networking-security/TrackerSyncAuthService';
import {
	fixtureConfig,
	freeTrackerPorts,
	privateFixture,
	loopback,
	startTrackerFixture,
	trackerFixtureEnv,
	trackerFixtureFiles,
	trackerFixtureKey,
	writeTrackerFixture
} from './support/trackerNodeProcess';
import type { TrackerNodeFixture } from './support/trackerNodeProcess.types';
import { withTempDir } from './support/temporary';

const macFixtureKey = 'synthetic-mac-node-key-0000000001';
const nucFixtureKey = 'synthetic-nuc-node-key-0000000001';

test('Tracker CLI receives a private prompt and confirms approval only after same-node provider readback', async () => {
	await withTempDir('tracker-device-fixture-', async (temporary) => {
		const root = realpathSync(temporary);
		trackerFixtureFiles(root);
		const [apiPort, syncPort] = await freeTrackerPorts(2);
		const fixture = writeTrackerFixture(root, {
			...fixtureConfig(root, 'synthetic-hub', apiPort),
			role: 'hub',
			syncPort
		});
		const owner = await startTrackerFixture(fixture);
		try {
			await proveSignIn(root, fixture);
		} finally {
			expect((await owner.stop()).code).toBe(0);
		}
	});
}, 25_000);

async function proveSignIn(root: string, fixture: TrackerNodeFixture) {
	const bin = join(root, 'test-bin');
	mkdirSync(bin);
	const codex = join(bin, 'codex');
	const reject = '#!/bin/sh\necho "Not logged in" >&2\nexit 1\n';
	writeFileSync(codex, reject, { mode: 0o700 });
	const api = loopback(fixture.config.apiPort) + '/device-sign-ins';
	const prompt = {
		provider: 'codex',
		code: 'MOCK-1234',
		expiresAt: new Date(Date.now() + 60_000).toISOString()
	};
	const dev = await command(fixture, bin, ['register'], JSON.stringify(prompt));
	expect(dev.exit).toBe(0);
	expect(dev.stdout.trim()).toMatch(/^[a-f0-9-]{36}$/);
	expect(dev.stdout + dev.stderr).not.toContain(prompt.code);
	const attempt = dev.stdout.trim();
	expect((await command(fixture, bin, ['verify', 'codex', attempt])).exit).toBe(1);
	expect(await (await fetch(api)).json()).toMatchObject([
		{ node: 'synthetic-hub', signIns: [{ id: attempt, state: 'waiting', code: prompt.code }] }
	]);
	writeFileSync(
		codex,
		'#!/bin/sh\ntest "$1 $2" = "login status" || exit 2\necho "Logged in using ChatGPT" >&2\n'
	);
	expect((await command(fixture, bin, ['verify', 'codex', attempt])).exit).toBe(0);
	const approved = await fetch(api);
	expect(approved.headers.get('cache-control')).toContain('no-store');
	const approval = await approved.text();
	expect(approval).toContain('"state":"approved"');
	expect(approval).not.toContain(prompt.code);
	expect(await (await fetch(loopback(fixture.config.apiPort) + '/status')).text()).not.toContain(
		prompt.code
	);
}

async function command(fixture: TrackerNodeFixture, bin: string, args: string[], input = '') {
	const env = trackerFixtureEnv(fixture);
	const child = spawn(env.HARNESS_EXECUTABLE, ['tracker', 'device-login', ...args], {
		env: { ...env, PATH: bin + delimiter + env.PATH },
		stdio: ['pipe', 'pipe', 'pipe']
	});
	child.stdin.end(input);
	const [[exit], stdout, stderr] = await Promise.all([
		once(child, 'close'),
		child.stdout.setEncoding('utf8').toArray(),
		child.stderr.setEncoding('utf8').toArray()
	]);
	return { exit, stdout: stdout.join(''), stderr: stderr.join('') };
}

test('a signed Mac request triggers only the target CLI and confirms the target profile', async () => {
	await withTempDir('tracker-device-target-', async (temporary) => {
		const root = realpathSync(temporary);
		trackerFixtureFiles(root);
		const [hubPort, syncPort, targetPort] = await freeTrackerPorts(3);
		const hub = writeTrackerFixture(root, {
			...fixtureConfig(root, 'grok-box', hubPort),
			role: 'hub',
			syncPort,
			providerSignIns: [],
			nodeSyncSecretFiles: {
				'harbor-mbp-2': join(root, 'source.key'),
				dcnuc3: join(root, 'target.key')
			}
		});
		privateFixture(join(root, 'source.key'), macFixtureKey);
		privateFixture(join(root, 'target.key'), nucFixtureKey);
		const upstream = loopback(syncPort);
		const target = writeTrackerFixture(root, {
			...fixtureConfig(root, 'dcnuc3', targetPort),
			role: 'spoke',
			syncSecretFile: join(root, 'target.key'),
			upstream: { url: upstream, nodeScoped: true },
			providerSignIns: ['codex'],
			deviceLoginStarts: ['codex']
		});
		const originalPath = process.env.PATH;
		const owner = await startTrackerFixture(hub);
		try {
			await queueFixtureSignIn(upstream);
			await proveTargetSignIn(root, target);
		} finally {
			process.env.PATH = originalPath;
			expect((await owner.stop()).code).toBe(0);
		}
	});
}, 30_000);

async function queueFixtureSignIn(origin: string) {
	const now = Date.now();
	const at = new Date(now).toISOString();
	const sample = {
		sample: {
			at,
			runner: {},
			device_login_node: 'dcnuc3',
			device_providers: [{ provider: 'codex', status: 'missing', checkedAt: at, canStart: true }]
		}
	};
	const intent = {
		id: randomUUID(),
		node: 'dcnuc3',
		provider: 'codex',
		expiresAt: new Date(now + 60_000).toISOString()
	};
	const start = '/sync/device-login-start';
	const target = { label: 'dcnuc3', key: nucFixtureKey };
	const mac = { label: 'harbor-mbp-2', key: macFixtureKey };
	await fixtureSync(origin, '/sync/machine', target, sample);
	expect((await fixtureSync(origin, start, target, intent)).status).toBe(404);
	expect(
		(await fixtureSync(origin, start, { ...mac, key: trackerFixtureKey }, intent)).status
	).toBe(401);
	expect(await (await fixtureSync(origin, start, mac, intent)).json()).toEqual({ queued: true });
	const other = await fixtureSync(origin, '/sync/machine', mac, {
		sample: { at, runner: {}, device_login_node: mac.label }
	});
	expect(await other.text()).not.toContain(intent.id);
}

function fixtureSync(
	origin: string,
	pathAndQuery: string,
	{ label, key }: { label: string; key: string },
	value: object
) {
	const request = { method: 'POST', pathAndQuery, body: JSON.stringify(value) } as const;
	return fetch(origin + pathAndQuery, {
		...request,
		headers: {
			'x-tracker-node': label,
			authorization: new TrackerSyncAuthService(key).authorizationHeader(request)
		}
	});
}

async function proveTargetSignIn(root: string, target: TrackerNodeFixture) {
	const bin = join(root, 'test-bin');
	const marker = join(root, 'home', 'fixture-approved');
	mkdirSync(bin);
	writeFileSync(
		join(bin, 'codex'),
		`#!/bin/sh
set -eu
case "$1 $2" in
	"login status")
		if [ -f "$HOME/fixture-approved" ]; then echo "Logged in using ChatGPT"
		else echo "Not logged in" >&2; exit 1; fi ;;
	"login --device-auth")
		printf '%s\n' 'https://auth.openai.com/codex/device' '2. Enter this one-time code (expires in 15 minutes)' 'MOCK-1234'
		while [ ! -f "$HOME/fixture-approved" ]; do sleep 0.1; done ;;
	*) exit 99 ;;
esac
`,
		{ mode: 0o700 }
	);
	process.env.PATH = bin + delimiter + process.env.PATH;
	const owner = await startTrackerFixture(target);
	const read = async () =>
		(await fetch(loopback(target.config.apiPort) + '/device-sign-ins')).text();
	try {
		await expect.poll(read, { timeout: 15_000 }).toContain('"code":"MOCK-1234"');
		privateFixture(marker, 'mock authorization');
		await expect.poll(read, { timeout: 8_000 }).toContain('"state":"approved"');
		expect(await read()).not.toContain('MOCK-1234');
	} finally {
		expect((await owner.stop()).code).toBe(0);
	}
}
