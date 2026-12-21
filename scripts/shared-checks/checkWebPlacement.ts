// @harness-uid u_sbz3zzk4fx
import { executeSelectTestHost } from '../../output/built-factories/TestFactory/steps/select-test-host/select-test-host';
import type { TrackerPlacement } from '../../src/utils/projects-sessions/trackerMachine.types';
import { spawnSync } from 'node:child_process';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { parseTrackerPlacement } from './checkPrimaryHostCapacity';
import { evaluateCandidate } from './checkPrimaryHostLeases';
const primary = 'daniel-primary-mbp';
const tracker = join(homedir(), '.local', 'bin', 'tracker');

export function currentCheckPlacement(memoryMiB?: number, includeUnavailable = false) {
	const demand = memoryMiB ? ['--needs-ram', String(Math.ceil(memoryMiB / 1024))] : [];
	const placement = spawnSync(tracker, ['place', '--kind', 'build', ...demand, '--json'], {
		encoding: 'utf8',
		timeout: 2_500,
		maxBuffer: 64 * 1024,
		stdio: ['ignore', 'pipe', 'ignore']
	});
	if (placement.status !== 0) return undefined;
	const parsed = parseTrackerPlacement(placement.stdout);
	if (
		!parsed?.ranked.every(
			(row) =>
				row &&
				typeof row.node === 'string' &&
				typeof row.fits === 'boolean' &&
				Array.isArray(row.reasons)
		)
	)
		return undefined;
	return includeUnavailable
		? parsed
		: { ...parsed, ranked: parsed.ranked.filter((row) => row.status === 'ok') };
}

// A missing report must never be taken as proof that the primary may run a browser.
export function selectWebHost(
	partKey: string,
	placement: TrackerPlacement | undefined,
	runtime: 'container' | 'web-review',
	kind: string,
	admission: {
		rootless?: boolean;
		primaryApproved?: boolean;
		activeLeases?: ReadonlyMap<string, number>;
	} = {}
) {
	if (!placement || !partKey.trim() || !['module', 'page', 'component', 'factory'].includes(kind))
		return undefined;
	const hosts = ['dcnuc3', 'harbor-mbp-2', 'daniel-primary-mbp'];
	const req = { partKey, hosts, placement, activeLeases: admission.activeLeases };
	const candidates = hosts.map((host, index) => {
		const reports = placement.ranked.filter((row) => row.node === host);
		if (reports.length !== 1) return undefined;
		const entry = reports[0]!;
		if (!['ok', 'busy', 'overloaded', 'offline'].includes(entry.status)) return undefined;
		const candidate = evaluateCandidate(host, index, entry, req);
		return {
			node: host,
			status: entry.status,
			fits: candidate.fits,
			freeSlots: Math.max(0, candidate.maxLeases - candidate.activeLeases),
			allowed: true,
			rootless: admission.rootless,
			primaryApproved: admission.primaryApproved
		};
	});
	if (hosts.some((host) => placement.ranked.filter((row) => row.node === host).length > 1))
		return undefined;
	return (
		executeSelectTestHost({
			placementRequest: { partKey, runtime, kind, candidates: candidates.filter(Boolean) }
		}).placementDecision.host ?? undefined
	);
}

export function primaryWebFallback(
	partKey: string,
	runtime: 'container' | 'web-review',
	kind: string,
	memoryMiB: number
) {
	const placement = currentCheckPlacement(memoryMiB, true);
	if (placement?.ranked.some((r) => r.node === 'dcnuc3' && r.fits && r.status === 'ok'))
		return false;
	return (
		selectWebHost(partKey, placement, runtime, kind, {
			primaryApproved: process.env.HARNESS_CHECK_ALLOW_LOCAL_E2E !== '0'
		}) === primary
	);
}
export async function admitWebSuite(suite: string, kind: string, memoryMiB: number) {
	const { isUiPartTesterHost } =
		await import('../../src/commands/development-tooling/factory-command/factoryRunUiPartHost');
	if (!isUiPartTesterHost(() => primaryWebFallback(suite, 'container', kind, memoryMiB)))
		throw new Error('Submit browser suites through the shared queue on an eligible host.');
	const { resolveE2eDockerEndpoint, localRootlessPodman } =
		await import('../../src/commands/execution-runtimes/e2e-runner/e2eDockerEndpoint');
	const endpoint = resolveE2eDockerEndpoint();
	if (endpoint.engine !== 'podman') return;
	const rootless = localRootlessPodman(endpoint);
	if (!rootless) throw new Error('Container admission requires local rootless Podman on dcnuc3.');
	// A held lease already reserved local CPU and memory. Asking for free capacity again would
	// refuse the suite because of the very run that started it.
	if (process.env.HARNESS_RESOURCE_LEASE) return;
	const placement = currentCheckPlacement(memoryMiB, true);
	if (selectWebHost(suite, placement, 'container', kind, { rootless }) !== 'dcnuc3')
		throw new Error('Container admission requires available NUC capacity.');
}

// The desktop suite explicitly allows a fresh native process on a dedicated Mac.
export async function runDesktopFallback(args: string[]) {
	const { isUiPartTesterHost } =
		await import('../../src/commands/development-tooling/factory-command/factoryRunUiPartHost');
	const hosted =
		process.env.GITHUB_ACTIONS === 'true' &&
		process.env.RUNNER_ENVIRONMENT === 'github-hosted' &&
		process.env.RUNNER_OS === 'macOS';
	if (process.platform !== 'darwin' || (!hosted && !isUiPartTesterHost()))
		throw new Error(
			'Desktop native tests require macos-vm or the configured dedicated Mac fallback.'
		);
	if (args.some((arg) => /^--(?:project|config)(?:=|$)|^-c/.test(arg)))
		throw new Error('Desktop native project is fixed.');
	return Bun.spawn(
		['bun', 'x', '--no-install', 'playwright', 'test', '--project=native', ...args],
		{ cwd: 'packages/desktop', stdin: 'inherit', stdout: 'inherit', stderr: 'inherit' }
	).exited;
}
