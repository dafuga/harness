// @harness-uid u_bl6xl2h4a3
import { execFile } from 'node:child_process';
import { userInfo } from 'node:os';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export type DockerDaemonProbeState = 'ok' | 'denied' | 'unreachable' | 'client-missing';

export interface DockerDaemonProbeResult {
	readonly state: DockerDaemonProbeState;
	/** Worker account the probe ran as; never elevated. */
	readonly user: string;
	/** Configured Docker context label (`current` when the worker's own context applies). */
	readonly context: string;
	readonly detail?: string;
}

export interface DockerDaemonExecInput {
	readonly executable: string;
	readonly args: readonly string[];
	readonly env: Readonly<Record<string, string | undefined>>;
	readonly timeoutMs: number;
}

export type DockerDaemonExec = (input: DockerDaemonExecInput) => string | Promise<string>;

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
	return last && last.length > 0 ? last : 'docker probe failed';
}

function isMissingClient(error: unknown): boolean {
	return (error as { code?: unknown })?.code === 'ENOENT';
}

export interface DockerDaemonProbeCache {
	readonly advertises: boolean;
	read(): DockerDaemonProbeResult;
	refresh(): Promise<DockerDaemonProbeResult>;
}

async function runDocker(exec: DockerDaemonExec, input: DockerDaemonExecInput): Promise<string> {
	return (await exec(input)).trim();
}

/**
 * Read-only async Docker daemon probe as the current worker user with the configured context.
 * Runs only `docker version` (client) and `docker info` (daemon identity); no sudo,
 * no pull/run/build, and no daemon mutation. Failures classify as denied, unreachable,
 * or client-missing so dispatch can hold a container proof before launch.
 */
export async function probeDockerDaemon(
	options: DockerDaemonProbeOptions = {}
): Promise<DockerDaemonProbeResult> {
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

async function classifyDockerProbe(input: {
	exec: DockerDaemonExec;
	executable: string;
	prefix: string[];
	env: Readonly<Record<string, string | undefined>>;
	timeoutMs: number;
	user: string;
	context: string;
}): Promise<DockerDaemonProbeResult> {
	const { exec, executable, prefix, env, timeoutMs, user, context } = input;
	try {
		await runDocker(exec, {
			executable,
			args: [...prefix, 'version', '--format', '{{.Client.Version}}'],
			env,
			timeoutMs
		});
	} catch (error) {
		return clientFailure(error, user, context);
	}
	try {
		const id = await runDocker(exec, {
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

async function defaultDockerExec(input: DockerDaemonExecInput): Promise<string> {
	const { stdout } = await execFileAsync(input.executable, [...input.args], {
		env: input.env,
		timeout: input.timeoutMs,
		encoding: 'utf8',
		maxBuffer: 65536
	});
	return stdout;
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

/** Cache an async probe so synchronous dispatch transactions never block on a subprocess. */
export function createDockerDaemonProbeCache(options: {
	syncProbe?: () => DockerDaemonProbeResult;
	probe?: () => Promise<DockerDaemonProbeResult>;
	eager?: boolean;
	ttlMs?: number;
	now?: () => number;
}): DockerDaemonProbeCache {
	const ttlMs = options.ttlMs ?? 60_000;
	const now = options.now ?? Date.now;
	const advertises = options.eager ?? Boolean(options.syncProbe);
	if (options.syncProbe) {
		let cached: { at: number; result: DockerDaemonProbeResult } | undefined;
		const read = () => {
			if (!cached || now() - cached.at >= ttlMs)
				cached = { at: now(), result: options.syncProbe!() };
			return cached.result;
		};
		return { advertises, read, refresh: async () => read() };
	}
	const probe = options.probe ?? (() => probeDockerDaemon({}));
	return createAsyncDockerProbeCache(probe, { advertises, ttlMs, now });
}

function createAsyncDockerProbeCache(
	probe: () => Promise<DockerDaemonProbeResult>,
	config: { advertises: boolean; ttlMs: number; now: () => number }
): DockerDaemonProbeCache {
	let cached: { at: number; result: DockerDaemonProbeResult } | undefined;
	let inFlight: Promise<DockerDaemonProbeResult> | undefined;
	let needed = config.advertises;
	const pending = (): DockerDaemonProbeResult => ({
		state: 'unreachable',
		user: probeUser(),
		context: 'current',
		detail: 'Docker daemon probe pending'
	});
	const runProbe = () =>
		probe()
			.then((result) => ((cached = { at: config.now(), result }), result))
			.finally(() => (inFlight = undefined));
	return {
		advertises: config.advertises,
		read: () => ((needed = true), cached?.result ?? pending()),
		refresh: () => {
			if (!needed) return Promise.resolve(cached?.result ?? pending());
			if (cached && config.now() - cached.at < config.ttlMs) return Promise.resolve(cached.result);
			return (inFlight ??= runProbe());
		}
	};
}
