// @harness-uid u_r7qgepnoax
import { ExpectedCliError } from '../../../core/development-tooling/errors';
import { randomUUID } from 'node:crypto';
import { factoryCheckId } from '../../../../scripts/shared-checks/checkTestFactory';
import {
	assertSharedCheckScript,
	e2eRequiredHost,
	remoteCancelInvocation,
	remoteCheckInvocation,
	repositoryName,
	runCheckWithResume,
	verifyCheckReceipt
} from './trackerLandingRemoteCheck';
import { runRemoteCheck } from './trackerLandingRemoteRetry';
import { requireSharedChecks } from './trackerLandingMessages';
import type {
	CheckedReceipt,
	CommonTicket,
	LandingGit,
	LandingPort
} from './trackerLandPull.types';
import type { LandingCheckRunner, LandingOptions } from './trackerLandingRemote.types';

export async function runLandingCheck(
	runner: LandingCheckRunner,
	target: { id: string; head: string; base: string },
	options?: LandingOptions
) {
	const { id, head, base } = target;
	const timeout = options?.checkTimeoutMs ?? 3_600_000;
	const maxAttempts = options?.maxCheckAttempts ?? 6;
	await requireSharedChecks(runner.tryCommand, head);
	assertSharedCheckScript(await runner.command('git', ['show', head + ':package.json']));
	const expectedTree = await runner.command('git', ['rev-parse', head + '^{tree}']);
	const local = await runCheckWithResume(
		() =>
			runner.tryCommand(
				'bun',
				['run', 'check', '--item', id, '--commit', head, '--exact', '--json'],
				timeout
			),
		maxAttempts
	);
	if (local.ok) return verifyCheckReceipt(local.stdout, head, base, expectedTree);
	const host = e2eRequiredHost(local.stdout);
	if (!host) throw new ExpectedCliError(`Landing command failed: bun run${local.reason}`);
	const repoSlug = repositoryName(await runner.command('git', ['remote', 'get-url', 'origin']));
	const repoName = repoSlug.split('/')[1] ?? 'harness';
	const remote = { id, head, base, tree: expectedTree, repoName, session: randomUUID() };
	const output = await checkOnHost(runner, host, remote, { ...options, timeout, maxAttempts });
	return verifyCheckReceipt(output, head, base, expectedTree);
}

export async function ensureLandingChecked(
	common: CommonTicket,
	target: { id: string; head: string; base: string; tree: string; factories: string[] },
	queue: LandingPort,
	git: LandingGit
): Promise<string[]> {
	const { tree, factories } = target;
	if (!factories.length) {
		const existing = await queue({ ...common, action: 'lookup-receipt', base: target.base, tree });
		if (
			existing.allowed &&
			existing.receipt?.base === target.base &&
			existing.receipt.tree === tree
		)
			return [];
	}
	const checked: CheckedReceipt = (await git.check(target.id, target.head, target.base)) ?? {
		tree,
		mode: 'focused',
		checkCount: 1
	};
	const checks = requireFactoryChecks(factories, checked.factoryChecks ?? []);
	await queue({
		...common,
		action: 'record-receipt',
		base: target.base,
		head: target.head,
		tree: checked.tree,
		mode: checked.mode,
		checkCount: checked.checkCount
	}).catch(() => {});
	return checks;
}

export function requireFactoryChecks(factories: string[], observed: string[]): string[] {
	const ids = new Set(observed);
	const missing = factories.filter((factory) => !ids.has(factoryCheckId(factory, 'mock')));
	if (missing.length)
		throw new ExpectedCliError(`Passing TestFactory receipt required for ${missing.join(', ')}`);
	return factories.flatMap((factory) =>
		[factoryCheckId(factory, 'mock'), factoryCheckId(factory, 'live')].filter((id) => ids.has(id))
	);
}

async function checkOnHost(
	runner: LandingCheckRunner,
	host: string,
	target: Parameters<typeof remoteCheckInvocation>[1],
	options: LandingOptions & { timeout: number }
) {
	const watch = remoteCheckInvocation(host, target);
	try {
		const result = await runRemoteCheck(
			() => runner.tryCommand(watch.bin, watch.args, options.timeout),
			runner.signal,
			options
		);
		if (result.ok) return result.stdout;
		if (result.disconnected)
			throw new ExpectedCliError(
				`Lost the connection to ${host} during the shared check${result.reason}. This is not a check failure: it may still be running there. Run tracker land again to reattach.`
			);
		throw new ExpectedCliError(
			`Landing command failed: ${watch.bin} ${watch.args[0]}${result.reason}`
		);
	} finally {
		if (runner.signal.aborted) await runner.cancel(remoteCancelInvocation(host, target));
	}
}
