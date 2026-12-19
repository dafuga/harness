// @harness-uid u_sbz3zzk4fx
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { getPriority, homedir, hostname } from 'node:os';
import { join, relative } from 'node:path';

import { isHeavyTestCommand } from '../../src/utils/execution-runtimes/withMacHeavyTestLane';
import { isContainerizedLinuxCheck } from './e2eContainerPlan';
import type { CheckOutcome } from './checkExecution.types';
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

function localCheckNode(): string {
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

export function backgroundArguments(args: string[]): string[] {
	// Keep background QoS (E-core pinning + throttled I/O) for interactive Macs, not the dedicated runner.
	const priority =
		process.platform === 'darwin' && !isDedicatedRunner() ? ['/usr/sbin/taskpolicy', '-b'] : [];
	return ['-n', String(Math.max(0, 10 - getPriority())), ...priority, ...args];
}

export function checkEnvironment(env: Record<string, string | undefined>) {
	const allowed =
		/^(?:PATH|HOME|TMPDIR|TMP|TEMP|USER|SHELL|TERM|LANG|TZ|CI|DISPLAY|XAUTHORITY|DEVELOPER_DIR|RUSTUP_TOOLCHAIN|CARGO_HOME|RUSTUP_HOME|BUN_INSTALL_CACHE_DIR|PLAYWRIGHT_BROWSERS_PATH|LC_\w+|HARNESS_RESOURCE_\w+|HARNESS_RESOURCES_HOME|HARNESS_DEBT_RATCHET_BASE)$/;
	return Object.fromEntries(Object.entries(env).filter(([name]) => allowed.test(name)));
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

// Only reviewed, network-free root tests. A new runner or setup shape needs a separate review.
const linuxTests = new Set([
	'test/resource-scripts.test.ts',
	'test/cli/render-unit.test.ts',
	'test/tracker-ember-routing.test.ts',
	'test/commands/projects-sessions/tracker-ask-options-cli.test.ts'
]);
const linuxSources = new Set([
	...linuxTests,
	'src/cli/program/renderUnit.ts',
	'src/utils/agents-providers/redirectTrackerRung.ts',
	'src/commands/projects-sessions/tracker-command/nativeTrackerRequest.ts'
]);
const sync = ['reports', 'desktop', 'hub']
	.map((name) => 'bun run --cwd packages/' + name + ' svelte-kit sync')
	.join(' && ');

function linuxCheck(check: SharedCheck): boolean {
	const { id, command, cwd, timeoutMs } = check;
	if (isContainerizedLinuxCheck(check)) return true;
	if (cwd !== '.') return false;
	if (linuxTests.has(id))
		return (
			timeoutMs === 600_000 &&
			command.length === 3 &&
			command[0] === '/bin/sh' &&
			command[1] === '-c' &&
			command[2] === 'bun x vitest run ' + id
		);
	return timeoutMs === undefined && linuxStatic(id, command);
}

function linuxStatic(id: string, command: string[]): boolean {
	const prefix =
		id === 'static:lint:.'
			? ['bun', 'x', '--no-install', 'eslint', '--no-warn-ignored', '--']
			: ['tsc-files'];
	if (id !== 'static:lint:.' && id !== 'static:types:.') return false;
	return (
		command.length > prefix.length &&
		prefix.every((arg, i) => command[i] === arg) &&
		command.slice(prefix.length).every((path) => linuxSources.has(path))
	);
}

export function allowsNuc(plan: CheckPlan): boolean {
	const setup = plan.setup ?? [];
	return (
		plan.importsChecked === true &&
		!checkNeedsHeavyLane(plan) &&
		setup.length <= 1 &&
		setup.every(
			(step) =>
				step.id === 'setup:1' &&
				step.cwd === undefined &&
				step.timeoutMs === 300_000 &&
				JSON.stringify(step.command) === JSON.stringify(['/bin/sh', '-c', sync])
		) &&
		plan.checks.some((check) => linuxTests.has(check.id)) &&
		new Set(plan.checks.map((check) => check.id)).size === plan.checks.length &&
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
	if (allowsNuc(plan)) return plan;
	if (
		checkNeedsHeavyLane(plan) ||
		!plan.checks.some((c) => c.id.startsWith('static:')) ||
		new Set(plan.checks.map((c) => c.id)).size !== plan.checks.length
	)
		return undefined;
	const selected = { ...plan, checks: plan.checks.filter((c) => linuxTests.has(c.id)) };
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
