// @harness-uid u_sbz3zzk4fx
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { getPriority, homedir, hostname } from 'node:os';
import { delimiter, join, relative } from 'node:path';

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

export function allowsE2e(): boolean {
	if (process.platform !== 'darwin' || process.env.GITHUB_ACTIONS === 'true') return true;
	try {
		const tracker = JSON.parse(
			readFileSync(join(homedir(), '.config', 'harness', 'tracker.json'), 'utf8')
		);
		return tracker.node === 'harbor-mbp-2';
	} catch {
		return /^harbor-mbp-2(?:\.|$)/i.test(hostname());
	}
}

export function backgroundArguments(args: string[]): string[] {
	// Keep background QoS (E-core pinning + throttled I/O) for interactive Macs, not the dedicated runner.
	const priority =
		process.platform === 'darwin' && !allowsE2e() ? ['/usr/sbin/taskpolicy', '-b'] : [];
	return ['-n', String(Math.max(0, 10 - getPriority())), ...priority, ...args];
}

export function checkEnvironment(env: Record<string, string | undefined>) {
	const allowed =
		/^(?:PATH|HOME|TMPDIR|TMP|TEMP|USER|SHELL|TERM|LANG|TZ|CI|DISPLAY|XAUTHORITY|DEVELOPER_DIR|RUSTUP_TOOLCHAIN|CARGO_HOME|RUSTUP_HOME|BUN_INSTALL_CACHE_DIR|PLAYWRIGHT_BROWSERS_PATH|LC_\w+|HARNESS_RESOURCE_\w+|HARNESS_RESOURCES_HOME|HARNESS_DEBT_RATCHET_BASE)$/;
	const filtered = Object.fromEntries(Object.entries(env).filter(([name]) => allowed.test(name)));
	const home = filtered.HOME || homedir();
	const entries = (filtered.PATH ?? '').split(delimiter).filter(Boolean);
	const toolchainBins = [
		filtered.CARGO_HOME ? join(filtered.CARGO_HOME, 'bin') : join(home, '.cargo', 'bin'),
		join(home, '.bun', 'bin'),
		'/opt/homebrew/bin',
		'/usr/local/bin'
	];
	for (const dir of toolchainBins) {
		if (!entries.includes(dir) && existsSync(dir)) entries.push(dir);
	}
	if (entries.length) filtered.PATH = entries.join(delimiter);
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
