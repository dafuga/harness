// @harness-uid u_sbz3zzk4fx
import type { VerifyConfig } from '../../src/core/verification-evidence/verifyTypes.types';
import { isMacSpot, linuxScenario, releaseSelection } from '../run-checks';
import rawVerify from '../../harness.verify.json';
import { spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { getPriority, homedir, hostname } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import ts from 'typescript';

import { isHeavyTestCommand } from '../../src/utils/execution-runtimes/withMacHeavyTestLane';
import { isContainerizedLinuxCheck } from './e2eContainerPlan';
import type { CheckOutcome } from './checkExecution.types';
import type { SyncRunner } from './checkScheduling.types';
import type {
	CandidateTree,
	CheckObservation,
	CheckPlan,
	CheckResult,
	SharedCheck
} from './sharedCheck.types';

export function checkNeedsHeavyLane(plan: CheckPlan): boolean {
	return (
		plan.mode !== 'focused' ||
		[...(plan.setup ?? []), ...plan.checks].some(
			(check) => Boolean(check.browser) || isHeavyTestCommand(check.command)
		)
	);
}

export function localCheckNode(): string {
	try {
		const tracker = JSON.parse(
			readFileSync(join(homedir(), '.config', 'harness', 'tracker.json'), 'utf8')
		);
		if (typeof tracker.node === 'string') return tracker.node;
	} catch {
		/* Fall back to the local hostname when no tracker config is present. */
	}
	return hostname();
}

export function isDedicatedRunner(): boolean {
	if (process.platform !== 'darwin' || process.env.GITHUB_ACTIONS === 'true') return true;
	return /^harbor-mbp-2(?:\.|$)/i.test(localCheckNode());
}

export function allowsE2e(): boolean {
	if (process.platform !== 'darwin' || process.env.GITHUB_ACTIONS === 'true') return true;
	if (process.env.HARNESS_CHECK_ALLOW_LOCAL_E2E === '0') return isDedicatedRunner();
	return /^(?:harbor-mbp-2|daniel-primary-mbp)(?:\.|$)/i.test(localCheckNode());
}

/** A shared release is meant to finish fast, so it is only lowered in priority, not throttled. */
export function backgroundArguments(args: string[], fast = false): string[] {
	// Keep background QoS (E-core pinning + throttled I/O) for interactive Macs, not the dedicated runner.
	const priority =
		process.platform === 'darwin' && !isDedicatedRunner() && !fast
			? ['/usr/sbin/taskpolicy', '-b']
			: [];
	return ['-n', String(Math.max(0, 10 - getPriority())), ...priority, ...args];
}

export function checkEnvironment(env: Record<string, string | undefined>) {
	const allowed =
		/^(?:PATH|HOME|TMPDIR|TMP|TEMP|USER|SHELL|TERM|LANG|TZ|CI|DISPLAY|XAUTHORITY|DEVELOPER_DIR|RUSTUP_TOOLCHAIN|CARGO_HOME|RUSTUP_HOME|BUN_INSTALL_CACHE_DIR|PLAYWRIGHT_BROWSERS_PATH|NODE_COMPILE_CACHE|PWTEST_CACHE_DIR|LC_\w+|HARNESS_RESOURCE_\w+|HARNESS_RESOURCES_HOME|HARNESS_DEBT_RATCHET_BASE)$/;
	return Object.fromEntries(Object.entries(env).filter(([name]) => allowed.test(name)));
}

function ambientDeclarationFiles(configPath: string, cwd: string): string[] {
	const read = ts.readConfigFile(configPath, ts.sys.readFile);
	if (read.error || !read.config) return [];
	const parsed = ts.parseJsonConfigFileContent(read.config, ts.sys, dirname(configPath));
	return parsed.fileNames
		.filter((file) => file.endsWith('.d.ts') && existsSync(file))
		.map((file) => relative(cwd, file));
}

export function isSvelteKitTypeConfig(cwd: string): boolean {
	const configPath = join(cwd, 'tsconfig.json');
	if (!existsSync(configPath) || !existsSync(join(cwd, 'package.json'))) return false;
	const read = ts.readConfigFile(configPath, ts.sys.readFile);
	return !read.error && read.config?.extends === './.svelte-kit/tsconfig.json';
}

export function needsSvelteKitSync(cwd: string): boolean {
	if (!isSvelteKitTypeConfig(cwd)) return false;
	return (
		!existsSync(join(cwd, '.svelte-kit', 'tsconfig.json')) ||
		!existsSync(join(cwd, '.svelte-kit', 'ambient.d.ts'))
	);
}

export function ensureSvelteKitSync(
	cwd: string,
	runSync: SyncRunner = (dir) =>
		spawnSync('bun', ['x', '--no-install', 'svelte-kit', 'sync'], {
			cwd: dir,
			encoding: 'utf8',
			timeout: 120_000
		})
): void {
	if (!needsSvelteKitSync(cwd)) return;
	const result = runSync(cwd);
	if (result.error) throw result.error;
	if (result.status !== 0) {
		const detail = (result.stderr || result.stdout || '').trim() || `exit ${result.status}`;
		throw new Error(`svelte-kit sync failed in ${cwd}: ${detail}`);
	}
}

export function checkTypeConfig(root: string, cwd: string, files: string[]): string {
	ensureSvelteKitSync(cwd);
	const config = join(cwd, `.harness-check-types-${randomUUID()}.json`);
	const extendsConfig = existsSync(join(cwd, 'tsconfig.json'))
		? './tsconfig.json'
		: relative(cwd, join(root, 'tsconfig.json'));
	const ambient = ambientDeclarationFiles(resolve(cwd, extendsConfig), cwd);
	const normalizedFiles = files.map((file) => relative(cwd, resolve(cwd, file)));
	writeFileSync(
		config,
		JSON.stringify({
			extends: extendsConfig,
			files: [...new Set([...normalizedFiles, ...ambient])],
			include: [],
			exclude: []
		}),
		{ flag: 'wx' }
	);
	return config;
}

const profiles: VerifyConfig['profiles'] = rawVerify.profiles;
const verify = {
	...rawVerify,
	checks: rawVerify.checks.map((check) => ({ ...profiles[check.profile ?? ''], ...check }))
};
function installed(path: string) {
	return (
		/^(?:[\w@][\w.@-]*\/)*[\w@][\w.@-]*\.[cm]?[jt]sx?$/.test(path) &&
		existsSync(new URL('../../' + path, import.meta.url))
	);
}

function linuxCheck(check: SharedCheck): boolean {
	if (isMacSpot(check)) return false;
	if (check.e2eContainer) return isContainerizedLinuxCheck(check);
	const { id, command, cwd, timeoutMs, browser } = check;
	if (!cwd)
		return (
			id === 'test/resource-scripts.test.ts' &&
			!browser &&
			JSON.stringify(command) === JSON.stringify(['bun', 'x', '--no-install', 'vitest', 'run', id])
		);
	if (id.includes(':') && !id.startsWith('static:')) return linuxScenario(check);
	if (cwd !== '.' && !/^packages\/[\w-]+$/.test(cwd)) return false;
	if (id.startsWith('static:'))
		return !browser && timeoutMs === undefined && linuxStatic(id, command, cwd);

	if (!installed(id) || !id.startsWith(cwd === '.' ? '' : cwd + '/')) return false;
	const target = cwd === '.' ? id : id.slice(cwd.length + 1);
	const spec = /\.spec\./.test(target);
	const own = verify.checks.find((entry) => entry.path === id);
	const template = own?.command ?? (spec ? verify.runners.playwright : verify.runners.vitest);
	const expected = template.replace('{target}', target);
	const graphical = spec || /\.e2e\.|tests\/e2e\//.test(id) || expected.includes('playwright');
	return (
		graphical === Boolean(browser) &&
		timeoutMs === (own?.timeoutMs ?? verify.timeouts.test) &&
		command.length === 3 &&
		command[0] === '/bin/sh' &&
		command[1] === '-c' &&
		command[2] === expected
	);
}

function linuxStatic(id: string, command: string[], cwd: string) {
	const prefix =
		id === 'static:lint:' + cwd
			? ['bun', 'x', '--no-install', 'eslint', '--no-warn-ignored', '--']
			: ['tsc-files'];
	if (id !== 'static:lint:' + cwd && id !== 'static:types:' + cwd) return false;
	return (
		command.length > prefix.length &&
		prefix.every((arg, i) => command[i] === arg) &&
		command.slice(prefix.length).every((path) => installed(cwd === '.' ? path : cwd + '/' + path))
	);
}

function reviewedSetup(step: SharedCheck, index: number) {
	return (
		step.id === 'setup:' + (index + 1) &&
		step.cwd === undefined &&
		!step.browser &&
		verify.setup
			.slice(1)
			.some(
				({ command, timeoutMs }) =>
					timeoutMs === step.timeoutMs &&
					JSON.stringify(step.command) === JSON.stringify(['/bin/sh', '-c', command])
			)
	);
}

export function allowsNuc(plan: CheckPlan): boolean {
	return (
		plan.mode === 'focused' &&
		plan.importsChecked === true &&
		(plan.setup ?? []).every(reviewedSetup) &&
		plan.checks.length > 0 &&
		new Set(plan.checks.map((c) => c.id)).size === plan.checks.length &&
		plan.checks.every(linuxCheck)
	);
}

function digest(value: unknown): string {
	return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

export function nucKey(check: SharedCheck): string {
	return digest(['1', 'linux', 'x64', check]);
}

// Both peers derive the same ordered projection. Never send a partial static command.
export function nucSelection(plan: CheckPlan): CheckPlan | undefined {
	if (plan.mode === 'release') return releaseSelection(plan);
	if (allowsNuc(plan)) return plan;
	if (new Set(plan.checks.map((c) => c.id)).size !== plan.checks.length) return undefined;
	const checks = plan.checks.filter(linuxCheck);
	if (!plan.checks.some((c) => isMacSpot(c) || c.id.includes(':'))) return undefined;
	const selected = { ...plan, checks };
	return allowsNuc(selected) ? selected : undefined;
}

export function candidateOutcome(candidate: CandidateTree, plan: CheckPlan, started: number) {
	return (
		status: CheckOutcome['status'],
		checks: CheckObservation[],
		detail = plan.reason,
		failureKind?: CheckResult['failureKind']
	): CheckOutcome => ({
		status,
		mode: plan.mode,
		...(plan.parts && { parts: plan.parts }),
		base: candidate.base,
		testedCommit: candidate.commit,
		workerRssBytes: process.memoryUsage().rss,
		tree: candidate.tree,
		checks,
		detail,
		...(failureKind ? { failureKind } : {}),
		elapsedMs: Math.round(performance.now() - started)
	});
}

// A Git writer can publish a result. Bind it to this offer, full plan and exact Linux selection.
export function nucReceipt(
	{ base, commit, tree }: CandidateTree,
	plan: CheckPlan,
	nonce: string
): string {
	const selected = nucSelection(plan);
	if (selected && selected !== plan)
		return digest(['dcnuc3-split-v1', nonce, base, commit, tree, plan, selected]);
	return digest(['dcnuc3-v1', nonce, base, commit, tree, plan]);
}

export function validNucJob(args: string[]): boolean {
	return (
		args.length === 5 &&
		args.slice(0, 3).every((id) => /^[0-9a-f]{40}$/.test(id)) &&
		/^[a-f0-9-]{36}$/.test(args[3]) &&
		/^[a-f0-9]{64}$/.test(args[4])
	);
}

export function expiredNucMessage(raw: string): string | undefined {
	const { base, commit, tree, nonce, signature, owner, expires } = JSON.parse(raw);
	const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
	if (
		!Number.isSafeInteger(expires) ||
		expires >= Date.now() ||
		!uuid.test(owner) ||
		!uuid.test(nonce)
	)
		return undefined;
	const args = [base, commit, tree, nonce, signature];
	if (!args.every((v) => typeof v === 'string') || !validNucJob(args)) return undefined;
	return JSON.stringify({ base, commit, tree, nonce, signature, owner, expires }) + '\n';
}
