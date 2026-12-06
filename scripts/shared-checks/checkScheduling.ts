// @harness-uid u_sbz3zzk4fx
import { ExpectedCliError } from '../../src/core/errors';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { getPriority, homedir, hostname } from 'node:os';
import { join, relative } from 'node:path';

import { isHeavyTestCommand } from '../../src/utils/execution-runtimes/withMacHeavyTestLane';
import type { CheckPlan } from './sharedCheck.types';

export function checkNeedsHeavyLane(plan: CheckPlan): boolean {
	return (
		plan.mode !== 'focused' ||
		[...(plan.setup ?? []), ...plan.checks].some(
			(check) => check.browser || isHeavyTestCommand(check.command)
		)
	);
}

const e2eMacNodes = new Set(['harbor-mbp-2', 'daniel-primary-mbp']);
export const defaultCheckConcurrency = 2;

export function checkConcurrency(
	override?: number,
	env: Record<string, string | undefined> = process.env
): number {
	if (override !== undefined && Number.isInteger(override) && override > 0) return override;
	const parsed = Number(env.HARNESS_SHARED_CHECK_CONCURRENCY);
	return Number.isInteger(parsed) && parsed > 0 ? parsed : defaultCheckConcurrency;
}

export function checkSlotWeight(
	release: boolean,
	capacity: number = defaultCheckConcurrency
): number {
	return release ? Math.min(capacity, 2) : 1;
}

export function localTrackerNode(home: string = homedir()): string | undefined {
	try {
		const tracker = JSON.parse(
			readFileSync(join(home, '.config', 'harness', 'tracker.json'), 'utf8')
		);
		return typeof tracker.node === 'string' ? tracker.node : undefined;
	} catch {
		return undefined;
	}
}

export function allowsE2e(
	options: { node?: string; host?: string; platform?: string; ci?: boolean } = {}
): boolean {
	const {
		node = localTrackerNode(),
		host = hostname(),
		platform = process.platform,
		ci = process.env.GITHUB_ACTIONS === 'true'
	} = options;
	if (platform !== 'darwin' || ci) return true;
	return node ? e2eMacNodes.has(node) : /^(?:harbor-mbp-2|daniel-primary-mbp)(?:\.|$)/i.test(host);
}

export function backgroundArguments(args: string[]): string[] {
	// Keep background QoS (E-core pinning + throttled I/O) for interactive Macs, not the dedicated runner.
	const dedicatedRunner =
		localTrackerNode() === 'harbor-mbp-2' || /^harbor-mbp-2(?:\.|$)/i.test(hostname());
	const priority =
		process.platform === 'darwin' && !dedicatedRunner ? ['/usr/sbin/taskpolicy', '-b'] : [];
	return ['-n', String(Math.max(0, 10 - getPriority())), ...priority, ...args];
}

const requiredWorkerPath = ['/usr/sbin', '/usr/bin', '/sbin'];

export function ensureWorkerPath(pathValue: string | undefined): string {
	const current = (pathValue ?? '').split(':').filter(Boolean);
	const missing = requiredWorkerPath.filter((dir) => !current.includes(dir));
	return [...missing, ...current].join(':');
}

export function checkEnvironment(env: Record<string, string | undefined>) {
	const allowed =
		/^(?:PATH|HOME|TMPDIR|TMP|TEMP|USER|SHELL|TERM|LANG|TZ|CI|DISPLAY|XAUTHORITY|DEVELOPER_DIR|RUSTUP_TOOLCHAIN|CARGO_HOME|RUSTUP_HOME|BUN_INSTALL_CACHE_DIR|PLAYWRIGHT_BROWSERS_PATH|LC_\w+|HARNESS_RESOURCE_\w+|HARNESS_RESOURCES_HOME|HARNESS_DEBT_RATCHET_BASE)$/;
	const filtered = Object.fromEntries(Object.entries(env).filter(([name]) => allowed.test(name)));
	filtered.PATH = ensureWorkerPath(filtered.PATH);
	return filtered;
}

export function checkTypeConfig(root: string, cwd: string, files: string[]): string {
	const config = join(cwd, `.harness-check-types-${randomUUID()}.json`);
	const extendsConfig = existsSync(join(cwd, 'tsconfig.json'))
		? './tsconfig.json'
		: relative(cwd, join(root, 'tsconfig.json'));
	writeFileSync(
		config,
		JSON.stringify({
			extends: extendsConfig,
			files,
			include: [],
			exclude: []
		}),
		{ flag: 'wx' }
	);
	return config;
}

export async function trackerNote(item: string, text: string): Promise<void> {
	const local = join(homedir(), '.local', 'bin', 'tracker');
	const child = Bun.spawn([existsSync(local) ? local : 'tracker', 'note', item, text], {
		stdin: 'ignore',
		stdout: 'ignore',
		stderr: 'ignore'
	});
	const timeout = setTimeout(() => child.kill(), 10_000);
	try {
		if ((await child.exited) !== 0) throw new ExpectedCliError('Tracker note failed.');
	} finally {
		clearTimeout(timeout);
	}
}

export function runCiPart(args: string[]): number {
	if (process.env.GITHUB_ACTIONS !== 'true' || args.length !== 2)
		throw new ExpectedCliError(
			'Check partitions run in GitHub Actions. Submit a combined release with bun run check --release.'
		);
	return (
		spawnSync(
			'bun',
			['scripts/with-resources.ts', 'agent-test', '--', 'bun', 'scripts/run-checks.ts', ...args],
			{ stdio: 'inherit' }
		).status ?? 1
	);
}
