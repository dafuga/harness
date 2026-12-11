// @harness-uid u_czp53bdy3p
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { constants } from 'node:fs';
import { open } from 'node:fs/promises';
import { availableParallelism, loadavg, userInfo } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { ExpectedCliError } from '../../core/errors';
import {
	trackerMacHeavyTestLoad,
	trackerOverloadedLoadPerCore
} from '../projects-sessions/trackerMachineStatus';

import type { LaneEnvironment, LaneHost } from './withMacHeavyTestLane.types';

const laneVariable = 'HARNESS_RESOURCE_HEAVY_TEST_LANE';
/** Fixed "1,5,15" load averages, so test fixtures never wait on the real host load. */
const loadOverride = 'HARNESS_TEST_LOAD_AVERAGE';
const legacyLock = '.harness-full-check.lock';
const lockBusy = 75;

// The runner argv and shell scripts used by Harness package commands.
const heavyRunner = /\bplaywright\s+test\b|\btest:(?:e2e|native|package|all)\b/;
const vitestE2e = /\bvitest\s+run\b[^;\n&|]*\.e2e\.test\./;
const shellToken = /(?:\\[\s\S]|"(?:\\[\s\S]|[^"\\])*"|'[^']*'|[^\s"'\\;&|])+|[\n;&|]/g;
const shellQuotes = /\\([\s\S])|"((?:\\[\s\S]|[^"\\])*)"|'([^']*)'/g;
const shellContinuation = '\\\n';

export function isHeavyTestCommand(args: readonly string[]): boolean {
	if (args[0] === 'bun' && args[1] === 'scripts/run-checks.ts') return true;
	const shell = (args[0] === 'sh' || args[0] === '/bin/sh') && args[1] === '-c';
	const words = shell ? shellCommandWords(args[2] ?? '') : args;
	const command = words
		.filter(
			(word, index) =>
				word !== '--exclude' && !word.startsWith('--exclude=') && words[index - 1] !== '--exclude'
		)
		.join(' ');
	return heavyRunner.test(command) || vitestE2e.test(command);
}

// Normalize static shell words without evaluating expansions or dropping command separators.
function shellCommandWords(script: string): string[] {
	return (script.match(shellToken) ?? [])
		.filter((word) => !/^(?:\\\n)+$/.test(word))
		.map((word) =>
			word.replace(
				shellQuotes,
				(match, escaped, doubleQuoted: string | undefined, singleQuoted) => {
					if (escaped !== undefined) return escaped === '\n' ? '' : escaped;
					return (
						doubleQuoted?.replace(/\\[\s\S]/g, (pair) =>
							pair === shellContinuation ? '' : pair
						) ??
						singleQuoted ??
						match
					);
				}
			)
		);
}

/** Apply the same lane budget across worktrees and resource homes for the OS account. */
export async function withMacHeavyTestLane<T>(
	{
		enabled,
		signal,
		waitTimeoutMs,
		loadWaitCapMs,
		env = process.env
	}: {
		enabled: boolean;
		signal: AbortSignal;
		waitTimeoutMs?: number;
		/** After this long under load pressure the start proceeds; the lane lock is still required. */
		loadWaitCapMs?: number;
		env?: LaneEnvironment;
	},
	run: (env: LaneEnvironment, beforeStart: () => Promise<void>) => Promise<T>,
	host?: LaneHost
): Promise<T> {
	if (
		!enabled ||
		process.platform !== 'darwin' ||
		(env[laneVariable] && env.HARNESS_RESOURCE_LEASE)
	)
		return await run(env, () => Promise.resolve());
	const local = host ?? {
		directory: userInfo().homedir,
		cores: availableParallelism(),
		load: laneHostLoad(env)
	};
	const wait =
		waitTimeoutMs === undefined
			? signal
			: AbortSignal.any([signal, AbortSignal.timeout(waitTimeoutMs)]);
	const hold = loadGate(local, loadWaitCapMs);
	const lock = await acquireLane(local, hold, wait);
	try {
		signal.throwIfAborted();
		return await run({ ...env, [laneVariable]: '1' }, () => waitForLoad(hold, wait));
	} finally {
		await lock.close();
	}
}

/** The load reader for the default host: the fixed override when it is valid, else loadavg. */
export function laneHostLoad(env: LaneEnvironment): () => number[] {
	const fixed = env[loadOverride]?.split(',').map((value) => Number(value.trim()));
	if (fixed?.length !== 3 || !fixed.every((value) => Number.isFinite(value) && value >= 0))
		return loadavg;
	return () => [...fixed];
}

async function acquireLane(host: LaneHost, hold: () => string | undefined, signal: AbortSignal) {
	const paths = [join(host.directory, legacyLock)];
	// A 10-core Mac can run two lanes while smaller Macs keep one.
	if (host.cores >= 10) paths.push(join(host.directory, legacyLock + '.2'));
	let lastNotice: string | undefined;
	while (true) {
		signal.throwIfAborted();
		const pressure = hold();
		if (!pressure) {
			for (const path of paths) {
				const lock = await tryLane(path, signal);
				if (lock) return lock;
			}
		}
		const reason = pressure ?? 'all macOS heavy test lanes are occupied';
		if (reason !== lastNotice) console.error(`[harness resources] Waiting: ${reason}`);
		lastNotice = reason;
		await delay(1000, undefined, { signal });
	}
}

async function waitForLoad(hold: () => string | undefined, signal: AbortSignal): Promise<void> {
	signal.throwIfAborted();
	const pressure = hold();
	if (pressure) console.error(`[harness resources] Waiting: ${pressure}`);
	while (hold()) await delay(1000, undefined, { signal });
}

/** Load pressure holds a start until the optional cap passes, then lets it proceed once. */
function loadGate(host: LaneHost, capMs?: number): () => string | undefined {
	let pressureSince: number | undefined;
	return () => {
		const pressure = loadHold(host);
		if (capMs === undefined) return pressure;
		if (!pressure) {
			if (pressureSince !== 0) pressureSince = undefined;
			return undefined;
		}
		pressureSince ??= Date.now();
		if (Date.now() - pressureSince < capMs) return pressure;
		if (pressureSince !== 0) {
			console.error(
				`[harness resources] Proceeding after ${capMs} ms under load pressure: ${pressure}`
			);
			pressureSince = 0;
		}
		return undefined;
	};
}

function loadHold(host: LaneHost): string | undefined {
	const [one, five] = host.load();
	const sustainedLimit = trackerOverloadedLoadPerCore * host.cores;
	if (one >= trackerMacHeavyTestLoad)
		return `1-min load ${one.toFixed(2)} (need under ${trackerMacHeavyTestLoad})`;
	return five > sustainedLimit
		? `5-min load ${five.toFixed(2)} (need at most ${sustainedLimit})`
		: undefined;
}

async function tryLane(path: string, signal: AbortSignal) {
	const lock = await open(
		path,
		constants.O_WRONLY | constants.O_CREAT | constants.O_NOFOLLOW,
		0o600
	);
	let acquired = false;
	try {
		// Descriptor mode preserves the lock in this process and keeps the legacy lock inode stable.
		const waiter = spawn('/usr/bin/lockf', ['-s', '-t', '0', '3'], {
			stdio: ['ignore', 'ignore', 'inherit', lock.fd],
			signal
		});
		const [code] = await once(waiter, 'exit');
		if (code === lockBusy) return undefined;
		if (code !== 0)
			throw new ExpectedCliError(`Could not acquire a macOS heavy test lane (lockf ${code})`);
		acquired = true;
		return lock;
	} finally {
		if (!acquired) await lock.close();
	}
}
