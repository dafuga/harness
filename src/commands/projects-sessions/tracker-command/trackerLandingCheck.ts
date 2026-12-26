// @harness-uid u_r7qgepnoax
import { ExpectedCliError } from '../../../core/development-tooling/errors';
import { z } from 'zod';
import { assertSharedCheckScript, isBehindDefaultBranch } from './trackerLandingRemoteCheck';
import { requireSharedChecks } from './trackerLandingMessages';
import { describeCheckFailure } from './trackerLandingFailure';
import type {
	CheckedReceipt,
	CommonTicket,
	LandingGit,
	LandingPort
} from './trackerLandPull.types';
import type { LandingCheckRunner, LandingOptions } from './trackerLandingRemote.types';

export class CandidateBehindBaseError extends ExpectedCliError {
	constructor() {
		super('The exact candidate is behind the default branch. Rebase the candidate and resubmit.');
	}
}

const receipt = z.object({
	head: z.string(),
	tree: z.string(),
	trial: z.literal(false),
	passed: z.literal(true),
	total: z.number().int().nonnegative(),
	cached: z.number().int().nonnegative(),
	base: z
		.string()
		.regex(/^[a-f0-9]{40}$/)
		.optional(),
	rows: z.array(
		z.object({
			id: z.string().min(1),
			error: z.undefined().optional(),
			elapsedMs: z.number().nonnegative()
		})
	)
});

function verified(output: string, head: string, tree: string): CheckedReceipt {
	const r = receipt.parse(JSON.parse(output));
	if (
		r.head !== head ||
		r.tree !== tree ||
		r.total !== r.cached + r.rows.length ||
		new Set(r.rows.map((row) => row.id)).size !== r.rows.length ||
		(!r.total && !r.base)
	)
		throw new ExpectedCliError('Unit receipt does not match the landing candidate');
	return { tree, checkCount: r.total, mode: 'focused' };
}

export async function runLandingCheck(
	runner: LandingCheckRunner,
	{ head, base }: { id: string; head: string; base: string },
	options?: LandingOptions
): Promise<CheckedReceipt> {
	await requireSharedChecks(runner.tryCommand, head);
	assertSharedCheckScript(await runner.command('git', ['show', head + ':package.json']), head);
	if (!(await runner.tryCommand('git', ['merge-base', '--is-ancestor', base, head])).ok)
		throw new CandidateBehindBaseError();
	const tree = await runner.command('git', ['rev-parse', head + '^{tree}']);
	const result = await runner.tryCommand(
		'bun',
		['src/cli/index.ts', 'test', 'units', '--commit', head, '--json'],
		options?.checkTimeoutMs ?? 600000
	);
	if (result.ok) return verified(result.stdout, head, tree);
	if (isBehindDefaultBranch(result.stdout)) throw new CandidateBehindBaseError();
	let failure = '';
	try {
		const rows = JSON.parse(result.stdout).rows;
		const row = rows?.find((r: { error?: string }) => r.error);
		if (row) failure = (' ' + row.id + ' ' + row.error).slice(0, 350);
	} catch {
		/* The CLI may fail before producing a receipt. */
	}
	throw new ExpectedCliError(
		'Landing command failed: harness test units' + describeCheckFailure(result) + failure
	);
}

export async function ensureLandingChecked(
	_common: CommonTicket,
	target: { id: string; head: string; base: string; factoryChanges: boolean },
	_queue: LandingPort,
	git: LandingGit
) {
	await git.check(target.id, target.head, target.base);
}
