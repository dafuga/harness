import { BoundedCommandAdapter } from '../../../adapters/execution-runtimes/BoundedCommandAdapter';
import { probeRemoteBuildHost } from './factoryRunRemoteBuildHost';
import type { RemoteBuildHostExec } from './factoryRunRemoteBuildHost.types';
import {
	assertSafeRemoteBuildHost,
	buildHostWorkSshArgv,
	REMOTE_BUILD_LOAD_LIMIT,
	requireHostWorkLeaseRunId
} from './factoryRunRemoteBuildHostSafety';
import { runTrackerHostWorkWithRetry } from './factoryRunTrackerRetry';
import { uiPartTransportQuoted } from './factoryRunUiPartTransport';
import { checkUiPartTransportRepoDir } from './factoryRunUiPartTransportPlan';

const quoted = uiPartTransportQuoted;

export type RemoteReleaseCheckName = 'tsc' | 'sweep' | 'preflight';

export const REMOTE_RELEASE_CHECK_COMMANDS: Record<RemoteReleaseCheckName, string> = {
	tsc: 'bun run typecheck',
	sweep: 'bun run check:hub',
	preflight: 'bun run check:reports && bun run check:e2e-list && bun run check:doc-links'
};

export interface RemoteReleaseCheckEntry {
	name: RemoteReleaseCheckName;
	command: string;
	ok: boolean;
	exitCode: number;
	durationMs: number;
	tail: string;
}

export interface RemoteReleaseChecksReport {
	ok: boolean;
	host: string;
	repoHead: string;
	load1: number;
	checks: RemoteReleaseCheckEntry[];
}

export interface RemoteReleaseChecksOptions {
	host: string;
	checks?: readonly RemoteReleaseCheckName[];
	remoteRepoDir?: string;
	cwd?: string;
	env?: Record<string, string | undefined>;
	exec?: RemoteBuildHostExec;
	retryDelaysMs?: readonly number[];
	sleep?: (ms: number) => Promise<void>;
}

function defaultExec(): RemoteBuildHostExec {
	const bounded = new BoundedCommandAdapter();
	return (program, args, opts) =>
		bounded.run(program, args, {
			cwd: opts.cwd,
			env: opts.env,
			timeoutMs: opts.timeoutMs,
			maxBuffer: 16 * 1024 * 1024
		});
}

export function parseRemoteReleaseCheckNames(raw?: string): RemoteReleaseCheckName[] {
	if (!raw?.trim()) return ['tsc', 'sweep', 'preflight'];
	const names = raw
		.split(',')
		.map((s) => s.trim())
		.filter(Boolean);
	const out: RemoteReleaseCheckName[] = [];
	for (const name of names) {
		if (!(name in REMOTE_RELEASE_CHECK_COMMANDS)) {
			throw Object.assign(
				new Error(`Unknown release check "${name}" (expected tsc, sweep, or preflight)`),
				{ code: 'E_INVALID_RELEASE_CHECK' }
			);
		}
		if (!out.includes(name as RemoteReleaseCheckName)) {
			out.push(name as RemoteReleaseCheckName);
		}
	}
	return out.length ? out : ['tsc', 'sweep', 'preflight'];
}

/**
 * Run release checks (tsc, sweep, preflight) on a remote build host (e.g. harbor-mbp-2)
 * strictly under the caller's managed tracker host-work lease. Never falls back locally.
 */
export async function runReleaseChecksOnBuildHost(
	options: RemoteReleaseChecksOptions
): Promise<RemoteReleaseChecksReport> {
	const env = options.env ?? process.env;
	const host = assertSafeRemoteBuildHost(options.host, env);
	const runId = requireHostWorkLeaseRunId(env);
	const cwd = options.cwd ?? process.cwd();
	const exec = options.exec ?? defaultExec();
	const remoteRepoDir = checkUiPartTransportRepoDir(options.remoteRepoDir ?? 'projects/harness');
	const checks = options.checks?.length ? [...options.checks] : (['tsc', 'sweep', 'preflight'] as const);

	const probe = await probeRemoteBuildHost(host, {
		remoteRepoDir,
		cwd,
		env,
		exec,
		retryDelaysMs: options.retryDelaysMs,
		sleep: options.sleep
	});
	if (!probe.loadBelow15) {
		throw Object.assign(
			new Error(`E_BUILD_HOST_OVERLOADED: ${host} load1=${probe.load1} >= ${REMOTE_BUILD_LOAD_LIMIT}`),
			{ code: 'E_BUILD_HOST_OVERLOADED', load1: probe.load1 }
		);
	}

	const results: RemoteReleaseCheckEntry[] = [];
	for (const name of checks) {
		const command = REMOTE_RELEASE_CHECK_COMMANDS[name];
		const remoteCmd = `/bin/bash -c ${quoted(
			`set -e; export PATH="$HOME/.bun/bin:$HOME/.local/bin:/opt/homebrew/bin:$PATH"; cd "$HOME/${remoteRepoDir}"; ${command}`
		)}`;
		const argv = buildHostWorkSshArgv(host, remoteCmd);
		const started = Date.now();
		const res = await runTrackerHostWorkWithRetry(
			() =>
				exec('tracker', argv.slice(1), {
					cwd,
					env: { META_API_KEY: undefined, TRACKER_RUN_ID: runId },
					timeoutMs: 900_000
				}),
			{ delaysMs: options.retryDelaysMs, sleep: options.sleep }
		);
		const combined = `${res.stdout.toString('utf8')}\n${res.stderr}`.trim();
		const tail = combined.slice(-600);
		results.push({
			name,
			command,
			ok: res.code === 0,
			exitCode: res.code,
			durationMs: Date.now() - started,
			tail
		});
	}

	return {
		ok: results.every((r) => r.ok),
		host,
		repoHead: probe.repoHead,
		load1: probe.load1,
		checks: results
	};
}
