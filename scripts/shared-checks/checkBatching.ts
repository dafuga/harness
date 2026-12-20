// @harness-uid u_sbz3zzk4fx
import type { BatchDescriptor, CheckGroup } from './checkBatching.types';
import { isContainerizedLinuxCheck } from './e2eContainerPlan';
import * as keys from './checkCache';
import type { SharedCheckCache } from './checkCache';
import type { CheckAttempt, CheckFailure, CheckSnapshot } from './checkExecution.types';
import { checkGit } from './checkGit';
import { runCheck } from './checkInvocation';
import { hasUnsafeCheckCleanup } from './checkTimeouts';
import type { CheckObservation, SharedCheck } from './sharedCheck.types';

const vitestPattern = /^bun x (?:--no-install )?vitest run ([A-Za-z0-9._/@-]+)$/;
const playwrightPattern =
	/^bun x (?:--no-install )?playwright test((?: --config [A-Za-z0-9._/@-]+)?) ([A-Za-z0-9._/@-]+)$/;
const vitestBatchLimit = 40;
const playwrightBatchLimit = 20;

export async function runBatchedChecks(
	{
		checks,
		satisfied
	}: { checks: SharedCheck[]; satisfied: ReadonlyMap<string, CheckObservation> },
	snapshot: CheckSnapshot,
	cache: SharedCheckCache,
	observed: CheckObservation[]
): Promise<CheckFailure | undefined> {
	const pending: SharedCheck[] = [];
	for (const [index, check] of checks.entries()) {
		const previous = satisfied.get(check.id);
		const prepare =
			['build', 'build:kernel'].includes(check.id) &&
			checks.slice(index + 1).some((next) => !satisfied.has(next.id));
		if (previous && !prepare) observed.push(previous);
		else pending.push(check);
	}
	for (const group of groupChecks(pending)) {
		const failed = await executeGroup(group, snapshot, cache, observed);
		if (failed) return failed;
	}
	return undefined;
}

function groupChecks(checks: SharedCheck[]): CheckGroup[] {
	const groups: CheckGroup[] = [];
	const openByKey = new Map<string, CheckGroup>();
	for (const check of checks) {
		const desc = describeBatchable(check);
		if (!desc) {
			groups.push({ targets: [], checks: [check] });
			continue;
		}
		const current = check.e2eContainer ? groups.at(-1) : openByKey.get(desc.key);
		if (
			current?.descriptor?.key === desc.key &&
			current.checks.length < desc.limit &&
			(!check.e2eContainer || current.targets.join(' ').length + desc.target.length < 512)
		) {
			current.checks.push(check);
			current.targets.push(desc.target);
			continue;
		}
		const created: CheckGroup = {
			descriptor: {
				key: desc.key,
				limit: desc.limit,
				prefix: desc.prefix,
				cwd: desc.cwd,
				browser: desc.browser
			},
			targets: [desc.target],
			checks: [check]
		};
		groups.push(created);
		openByKey.set(desc.key, created);
	}
	return groups;
}

function describeBatchable(check: SharedCheck): BatchDescriptor | undefined {
	if (check.e2eContainer) {
		const { focus, ...lane } = check.e2eContainer;
		if (
			!focus ||
			focus.includes(' ') ||
			/crash|permission|native|clean[-_]?process|persistent|launch|profile/i.test(focus) ||
			!isContainerizedLinuxCheck(check)
		)
			return;
		const prefix = check.command.slice(0, -1);
		return {
			key: JSON.stringify([lane, prefix, check.timeoutMs]),
			limit: playwrightBatchLimit,
			prefix,
			target: focus,
			cwd: '.',
			browser: true
		};
	}
	if (check.command[0] !== '/bin/sh' || check.command[1] !== '-c' || check.command.length !== 3)
		return undefined;
	const shell = check.command[2].trim();
	const cwd = check.cwd ?? '.';
	const vitest = vitestPattern.exec(shell);
	if (vitest) {
		return {
			key: `vitest:${cwd}:${Boolean(check.browser)}`,
			limit: vitestBatchLimit,
			prefix: ['bun', 'x', '--no-install', 'vitest', 'run'],
			target: vitest[1],
			cwd,
			browser: Boolean(check.browser)
		};
	}
	const playwright = playwrightPattern.exec(shell);
	if (!playwright) return undefined;
	const configArgs = playwright[1] ? playwright[1].trim().split(' ') : [];
	return {
		key: `playwright:${cwd}:${playwright[1]}`,
		limit: playwrightBatchLimit,
		prefix: ['bun', 'x', '--no-install', 'playwright', 'test', ...configArgs],
		target: playwright[2],
		cwd,
		browser: true
	};
}

async function executeGroup(
	group: CheckGroup,
	snapshot: CheckSnapshot,
	cache: SharedCheckCache,
	observed: CheckObservation[]
): Promise<CheckFailure | undefined> {
	if (group.checks.length === 1 || !group.descriptor)
		return executeSingle(group.checks[0], snapshot, cache, observed);
	const batchCheck = combinedCheck(group);
	const result = await runCheck(snapshot, batchCheck);
	snapshot.signal.throwIfAborted();
	if (result.status === 'passed') {
		checkGit(snapshot.directory, ['diff', '--quiet', 'HEAD', '--']);
		const perCheckMs = Math.round(result.durationMs / group.checks.length);
		for (const check of group.checks) {
			observed.push({
				id: check.id,
				key: keys.checkKey(check),
				source: 'executed',
				ms: perCheckMs,
				log: result.log.path
			});
			cache.save(check);
		}
		return undefined;
	}
	const mid = Math.ceil(group.checks.length / 2);
	const left: CheckGroup = {
		descriptor: group.descriptor,
		targets: group.targets.slice(0, mid),
		checks: group.checks.slice(0, mid)
	};
	const right: CheckGroup = {
		descriptor: group.descriptor,
		targets: group.targets.slice(mid),
		checks: group.checks.slice(mid)
	};
	return (
		(await executeGroup(left, snapshot, cache, observed)) ??
		(await executeGroup(right, snapshot, cache, observed))
	);
}

async function executeSingle(
	check: SharedCheck,
	snapshot: CheckSnapshot,
	cache: SharedCheckCache,
	observed: CheckObservation[]
): Promise<CheckFailure | undefined> {
	const result = await runCheck(snapshot, check);
	snapshot.signal.throwIfAborted();
	observed.push({
		id: check.id,
		key: keys.checkKey(check),
		source: 'executed',
		ms: result.durationMs,
		log: result.log.path,
		...(result.shardLogs ? { shardLogs: result.shardLogs } : {}),
		...(result.timeoutRetry ? { timeoutRetry: result.timeoutRetry } : {})
	});
	if (result.status !== 'passed') return formatCheckFailure(check, result);
	checkGit(snapshot.directory, ['diff', '--quiet', 'HEAD', '--']);
	cache.save(check);
	return undefined;
}

export function formatCheckFailure(check: SharedCheck, result: CheckAttempt): CheckFailure {
	const retry = result.timeoutRetry ? ` Initial timeout log: ${result.timeoutRetry.log}.` : '';
	const kind = hasUnsafeCheckCleanup(result)
		? 'unsafe-cleanup'
		: result.status === 'timeout'
			? 'timeout'
			: undefined;
	return {
		detail: `${check.id} ${result.status}. Log: ${result.log.path}.${retry}`,
		kind,
		check,
		log: result.log.path
	};
}

function combinedCheck(group: CheckGroup): SharedCheck {
	if (group.checks.length === 1 || !group.descriptor) return group.checks[0];
	const first = group.checks[0];
	if (first.e2eContainer) {
		const focus = group.targets.join(' ');
		return {
			...first,
			id: 'e2e:container:' + first.e2eContainer.suite + ':' + focus,
			command: [...group.descriptor.prefix, focus],
			e2eContainer: { ...first.e2eContainer, focus }
		};
	}
	return {
		id: `batch:${group.descriptor.key}:${group.checks.length}`,
		cwd: group.descriptor.cwd,
		command: [...group.descriptor.prefix, ...group.targets],
		timeoutMs: Math.max(...group.checks.map((c) => c.timeoutMs ?? 600_000)),
		browser: group.descriptor.browser
	};
}

export function nucBatches(checks: SharedCheck[]) {
	return groupChecks(checks).map(combinedCheck);
}
