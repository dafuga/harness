// @harness-uid u_r7qgepnoax
import { ExpectedCliError } from '../../../core/development-tooling/errors';
import { randomUUID } from 'node:crypto';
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
