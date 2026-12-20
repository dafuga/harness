import { spawnSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import {
	credentialKeyIn,
	evaluateHubParityGate,
	parseHubParityEvidence,
	probeHubOrigin
} from '../scripts/hub-parity-gate';
import type { HubParityEvidence } from '../scripts/hub-parity-gate.types';

const desktopRoot = fileURLToPath(new URL('..', import.meta.url));
const now = Date.parse('2026-12-20T04:00:00.000Z');
const fresh = new Date(now).toISOString();
const previewOrigin = 'https://proof-0zrebk.dafuga-harness.pages.dev';

/** Run #5001 facts: empty origin pin, configured=false, zero application tables. */
const run5001: HubParityEvidence = {
	observedAt: fresh,
	environmentOwner: '',
	origin: '',
	buildRevision: '6d3d5b94c6',
	database: { isolated: false, migrated: false },
	ownerSignIn: { configured: false, verified: false },
	handoff: { macBrowserReturn: false, iosSimulatorAdapter: false },
	overview: { authorized: false, populated: false }
};

/** Ready isolated Hub facts from the Mac preview lane (counts/flags only). */
const readyHub: HubParityEvidence = {
	observedAt: fresh,
	environmentOwner: '2dc1pv parent (Chief of Staff routed)',
	origin: previewOrigin,
	buildRevision: '2013a9d9582',
	database: { isolated: true, migrated: true },
	ownerSignIn: { configured: true, verified: true },
	handoff: { macBrowserReturn: true, iosSimulatorAdapter: false },
	overview: { authorized: true, populated: true }
};

const prerequisites = (verdict: ReturnType<typeof evaluateHubParityGate>) =>
	verdict.blockers.map((item) => item.prerequisite);

test('run #5001 facts block signed-in parity on every missing prerequisite but never signed-out work', () => {
	for (const mode of ['signed-in-ios', 'signed-in-mac'] as const) {
		const verdict = evaluateHubParityGate(run5001, mode, now);
		expect(verdict.ready, mode).toBe(false);
		expect(prerequisites(verdict)).toContain('environmentOwner');
		expect(prerequisites(verdict)).toContain('pinnedOrigin');
		expect(prerequisites(verdict)).toContain('database');
		expect(prerequisites(verdict)).toContain('ownerSignIn');
		expect(prerequisites(verdict)).toContain('overview');
	}
	expect(prerequisites(evaluateHubParityGate(run5001, 'signed-in-ios', now))).toContain(
		'handoffIos'
	);
	expect(prerequisites(evaluateHubParityGate(run5001, 'signed-in-mac', now))).toContain(
		'handoffMac'
	);
	expect(evaluateHubParityGate(run5001, 'signed-out', now).ready).toBe(true);
});

test('a ready isolated Hub passes Mac parity and blocks iOS only on the simulator approval adapter', () => {
	expect(evaluateHubParityGate(readyHub, 'signed-in-mac', now)).toMatchObject({
		ready: true,
		blockers: []
	});
	const ios = evaluateHubParityGate(readyHub, 'signed-in-ios', now);
	expect(ios.ready).toBe(false);
	expect(prerequisites(ios)).toEqual(['handoffIos']);
});

test('production origin, fixture replies and auth bypass are hard blocks', () => {
	for (const evidence of [
		{ ...readyHub, origin: 'https://dafuga-harness.pages.dev' },
		{ ...readyHub, fixtureReplies: true },
		{ ...readyHub, authBypass: true }
	]) {
		const verdict = evaluateHubParityGate(evidence, 'signed-in-mac', now);
		expect(verdict.ready).toBe(false);
		expect(prerequisites(verdict)).toContain('forbidden-substitute');
	}
});

test('stale evidence blocks even when every prerequisite reads true', () => {
	const stale = { ...readyHub, observedAt: new Date(now - 31 * 60_000).toISOString() };
	const verdict = evaluateHubParityGate(stale, 'signed-in-mac', now);
	expect(verdict.ready).toBe(false);
	expect(prerequisites(verdict)).toEqual(['freshness']);
});

test.each([
	'http://hub.example.invalid',
	'https://hub.example.invalid/',
	'https://Hub.example.invalid',
	'https://localhost',
	'https://127.0.0.1',
	'https://10.0.0.5',
	'hub.example.invalid'
])('a non-canonical or local origin (%s) blocks the pin', (origin) => {
	const verdict = evaluateHubParityGate({ ...readyHub, origin }, 'signed-in-mac', now);
	expect(prerequisites(verdict)).toContain('pinnedOrigin');
});

test('credential-shaped evidence keys are rejected without echoing values', () => {
	const raw = { ...readyHub, ownerSignIn: { configured: true, authorization: 'do-not-print' } };
	expect(credentialKeyIn(raw)).toBe('evidence.ownerSignIn.authorization');
	const parsed = parseHubParityEvidence(raw);
	expect(parsed).toHaveProperty('error');
	if ('error' in parsed) expect(parsed.error).not.toContain('do-not-print');
});

test('the probe records only configured and status codes, never body fields', async () => {
	const seen: string[] = [];
	const fakeFetch = (async (url: string | URL) => {
		seen.push(String(url));
		if (String(url).endsWith('/api/auth/status'))
			return {
				ok: true,
				status: 200,
				json: async () => ({ configured: true, clientId: 'public-client-id-value' })
			};
		return { ok: false, status: 401, json: async () => ({ error: 'session-required' }) };
	}) as unknown as typeof fetch;
	const probe = await probeHubOrigin(previewOrigin, fakeFetch);
	expect(probe).toEqual({ configured: true, overviewUnauthStatus: 401 });
	expect(JSON.stringify(probe)).not.toContain('public-client-id-value');
	expect(seen).toEqual([
		`${previewOrigin}/api/auth/status`,
		`${previewOrigin}/api/tracker-overview`
	]);
});

async function runCli(evidence: unknown, mode: string, origin?: string) {
	const dir = await mkdtemp(join(tmpdir(), 'hub-parity-gate-'));
	const file = join(dir, 'evidence.json');
	await writeFile(file, JSON.stringify(evidence));
	const preload = join(dir, 'offline.js');
	await writeFile(
		preload,
		`globalThis.fetch = async () => {
		console.error('offline probe');
		return Response.json({ configured: true });
	};`
	);
	const args = [
		'scripts/hub-parity-gate-cli.ts',
		'--evidence',
		file,
		'--mode',
		mode,
		'--now',
		fresh
	];
	if (origin) args.push('--origin', origin);
	try {
		return spawnSync('bun', ['--preload', preload, ...args], {
			cwd: desktopRoot,
			encoding: 'utf8'
		});
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
}

test('the CLI exits 0 for a ready Mac gate, 2 for blocked iOS and 1 for credential-bearing evidence', async () => {
	const ready = await runCli(readyHub, 'signed-in-mac');
	expect(ready.status, ready.stderr).toBe(0);
	expect(ready.stdout).toContain('READY signed-in-mac');
	const blocked = await runCli(readyHub, 'signed-in-ios');
	expect(blocked.status).toBe(2);
	expect(blocked.stdout).toContain('BLOCKED signed-in-ios handoffIos');
	const invalid = await runCli({ ...readyHub, secret: 'do-not-print' }, 'signed-in-mac');
	expect(invalid.status).toBe(1);
	expect(invalid.stderr).not.toContain('do-not-print');
	const signedOut = await runCli(run5001, 'signed-out');
	expect(signedOut.status).toBe(0);
	expect(signedOut.stdout).toContain('READY signed-out');
}, 60000);

test.each(['signed-in-mac', 'signed-in-ios'])(
	'%s cannot transfer handoff proof to another preview',
	async (mode) => {
		const evidence = {
			...readyHub,
			handoff: { macBrowserReturn: true, iosSimulatorAdapter: true }
		};
		const result = await runCli(evidence, mode, 'https://another.example.invalid');
		expect(result.stderr).toContain('probe origin must match the recorded native origin');
		expect(result.stderr).not.toContain('offline probe');
		expect(result.status).toBe(1);
	}
);

test('a matching probe cannot supply missing native approval', async () => {
	for (const [mode, blocker] of [
		['signed-in-mac', 'handoffMac'],
		['signed-in-ios', 'handoffIos']
	]) {
		const result = await runCli({ ...readyHub, handoff: {} }, mode, previewOrigin);
		expect(result.stderr).toContain('offline probe');
		expect(result.status).toBe(2);
		expect(result.stdout).toContain(`BLOCKED ${mode} ${blocker}`);
	}
});
