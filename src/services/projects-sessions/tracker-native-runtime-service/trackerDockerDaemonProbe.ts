// @harness-uid u_bl6xl2h4a3
import { execFileSync } from 'node:child_process';
import { userInfo } from 'node:os';

export type DockerDaemonProbeState = 'ok' | 'denied' | 'unreachable' | 'client-missing';

export interface DockerDaemonProbeResult {
	readonly state: DockerDaemonProbeState;
	/** Worker account the probe ran as; never elevated. */
	readonly user: string;
	/** Configured Docker context label (`current` when the worker's own context applies). */
	readonly context: string;
	readonly detail?: string;
}

export type DockerDaemonExec = (input: {
	readonly executable: string;
	readonly args: readonly string[];
	readonly env: Readonly<Record<string, string | undefined>>;
	readonly timeoutMs: number;
}) => string;

export interface DockerDaemonProbeOptions {
	readonly executable?: string;
	readonly context?: string;
	readonly user?: string;
	readonly timeoutMs?: number;
	readonly env?: Readonly<Record<string, string | undefined>>;
	readonly exec?: DockerDaemonExec;
}

const contextPattern = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/;
const deniedPattern = /permission denied/i;

function probeUser(option?: string): string {
	if (option) return option;
	try {
		return userInfo().username;
	} catch {
		return 'unknown';
	}
}

function probeEnv(env?: Readonly<Record<string, string | undefined>>) {
	// Minimal env only: never inherit DOCKER_HOST, tokens, or other worker secrets.
	return { PATH: env?.PATH ?? process.env.PATH, HOME: env?.HOME ?? process.env.HOME };
}

function contextArgs(context?: string): string[] {
	return context ? ['--context', context] : [];
}

function errorDetail(error: unknown): string {
	const stderr = (error as { stderr?: unknown })?.stderr;
	if (typeof stderr === 'string' && stderr.trim()) return stderr.trim().split('\n').at(-1)!;
	const message = error instanceof Error ? error.message : String(error);
	const last = message.split('\n').at(-1)?.trim();
	if (!last) return 'docker probe failed';
	return last;
}

function isMissingClient(error: unknown): boolean {
	return (error as { code?: unknown })?.code === 'ENOENT';
}

function runDocker(exec: DockerDaemonExec, input: Parameters<DockerDaemonExec>[0]): string {
	return exec(input).trim();
}

/**
 * Read-only Docker daemon probe as the current worker user with the configured context.
 * Runs only `docker version` (client) and `docker info` (daemon identity); no sudo,
 * no pull/run/build, and no daemon mutation. Failures classify as denied, unreachable,
 * or client-missing so dispatch can hold a container proof before launch.
 */
export function probeDockerDaemon(options: DockerDaemonProbeOptions = {}): DockerDaemonProbeResult {
	const user = probeUser(options.user);
	const contextLabel = options.context ?? 'current';
	if (options.context && !contextPattern.test(options.context))
		return { state: 'unreachable', user, context: contextLabel, detail: 'invalid Docker context' };
	return classifyDockerProbe({
		exec: options.exec ?? defaultDockerExec,
		executable: options.executable ?? 'docker',
		prefix: contextArgs(options.context),
		env: probeEnv(options.env),
		timeoutMs: options.timeoutMs ?? 5000,
		user,
		context: contextLabel
	});
}

function classifyDockerProbe(input: {
	exec: DockerDaemonExec;
	executable: string;
	prefix: string[];
	env: Readonly<Record<string, string | undefined>>;
	timeoutMs: number;
	user: string;
	context: string;
}): DockerDaemonProbeResult {
	const { exec, executable, prefix, env, timeoutMs, user, context } = input;
	try {
		runDocker(exec, {
			executable,
			args: [...prefix, 'version', '--format', '{{.Client.Version}}'],
			env,
			timeoutMs
		});
	} catch (error) {
		return clientFailure(error, user, context);
	}
	try {
		const id = runDocker(exec, {
			executable,
			args: [...prefix, 'info', '--format', '{{.ID}}'],
			env,
			timeoutMs
		});
		if (id) return { state: 'ok', user, context };
		return { state: 'unreachable', user, context, detail: 'empty daemon identity' };
	} catch (error) {
		return daemonFailure(error, user, context);
	}
}

function clientFailure(error: unknown, user: string, context: string): DockerDaemonProbeResult {
	if (isMissingClient(error))
		return { state: 'client-missing', user, context, detail: 'docker client not found' };
	return { state: 'unreachable', user, context, detail: errorDetail(error) };
}

function daemonFailure(error: unknown, user: string, context: string): DockerDaemonProbeResult {
	const detail = errorDetail(error);
	if (isMissingClient(error))
		return { state: 'client-missing', user, context, detail: 'docker client not found' };
	if (deniedPattern.test(detail)) return { state: 'denied', user, context, detail };
	return { state: 'unreachable', user, context, detail };
}

function defaultDockerExec(input: Parameters<DockerDaemonExec>[0]): string {
	return execFileSync(input.executable, [...input.args], {
		env: input.env,
		timeout: input.timeoutMs,
		encoding: 'utf8',
		stdio: ['ignore', 'pipe', 'pipe'],
		maxBuffer: 65536
	});
}

/** Profile patch for a probe verdict; the live verdict wins over a static claim. */
export function dockerProbeProfilePatch(
	probe: DockerDaemonProbeResult,
	capabilityId: string,
	claimed: readonly string[] = []
) {
	const kept = claimed.filter((id) => id !== capabilityId);
	return {
		hostCapabilities: probe.state === 'ok' ? [...kept, capabilityId] : kept,
		dockerDaemonProbe: probe
	};
}

/** Cache a synchronous probe for a short TTL so capacity sampling stays cheap. */
export function cachedDockerDaemonProbe(
	probe: () => DockerDaemonProbeResult,
	ttlMs = 60_000,
	now: () => number = Date.now
): () => DockerDaemonProbeResult {
	let cached: { at: number; result: DockerDaemonProbeResult } | undefined;
	return () => {
		if (!cached || now() - cached.at >= ttlMs) cached = { at: now(), result: probe() };
		return cached.result;
	};
}
