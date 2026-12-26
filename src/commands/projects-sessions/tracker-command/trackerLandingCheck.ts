// @harness-uid u_r7qgepnoax
import { ExpectedCliError } from '../../../core/development-tooling/errors';
import { z } from 'zod';
import { assertSharedCheckScript, isBehindDefaultBranch } from './trackerLandingRemoteCheck';
import { requireSharedChecks } from './trackerLandingMessages';
import {
	LANDING_GATE_CHECK,
	LandingCheckFailure,
	candidateLandingGate,
	describeCheckFailure,
	landingFailurePrerequisite
} from './trackerLandingFailure';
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

const short = (id: string): string => id.slice(0, 12);

async function runnerRevision(
	runner: LandingCheckRunner,
	options?: LandingOptions
): Promise<string> {
	if (options?.runnerRevision) return options.runnerRevision;
	const revision = await runner.tryCommand('git', ['rev-parse', 'HEAD']);
	return revision.ok && /^[a-f0-9]{40}$/.test(revision.stdout) ? revision.stdout : 'unknown';
}

type FailureFactory = (detail: string, prerequisite: string) => LandingCheckFailure;

/** A stale runner expecting the retired gate must fail here with a receipt, not after dispatch (#3269). */
function gateIncompatibility(input: {
	packageJson: string;
	head: string;
	revision: string;
	expected: string;
	fail: FailureFactory;
}): LandingCheckFailure | undefined {
	const { packageJson, head, revision, expected, fail } = input;
	const parsed = JSON.parse(packageJson) as { scripts?: { check?: string } };
	const gate = candidateLandingGate(parsed.scripts?.check, true);
	const expectedGate = candidateLandingGate(expected, true);
	if (gate === expectedGate) return undefined;
	const detail =
		`Landing gate incompatible for candidate ${short(head)}: candidate gate ` +
		`"${parsed.scripts?.check ?? 'missing'}" (${gate}) does not match runner gate ` +
		`"${expected}" (${expectedGate}) at runner ${short(revision)}. ` +
		'Update the runner or the candidate gate, then resubmit.';
	return fail(detail, landingFailurePrerequisite(parsed.scripts?.check ?? '', 'candidate-gate'));
}

/** Require the candidate's unit entry point, or fail terminally naming the missing gate. */
async function requireCandidateChecks(
	runner: LandingCheckRunner,
	head: string,
	fail: FailureFactory
): Promise<void> {
	try {
		await requireSharedChecks(runner.tryCommand, head);
	} catch (error) {
		const detail = error instanceof Error ? error.message : 'candidate lacks the units entry point';
		throw fail(detail, landingFailurePrerequisite(detail, 'candidate-gate'));
	}
}

/** Verify a passing unit receipt, or fail terminally naming the mismatch. */
function checkedOrFail(
	output: string,
	head: string,
	tree: string,
	fail: FailureFactory
): CheckedReceipt {
	try {
		return verified(output, head, tree);
	} catch (error) {
		const detail = error instanceof Error ? error.message : 'unit receipt mismatch';
		throw fail(detail, landingFailurePrerequisite(detail, 'unit-gate'));
	}
}

/** Bounded detail for a failed unit run: receipt reason plus the first failing row. */
function unitFailureDetail(result: { stdout: string; reason: string }): string {
	let failure = '';
	try {
		const rows = JSON.parse(result.stdout).rows;
		const row = rows?.find((r: { error?: string }) => r.error);
		if (row) failure = (' ' + row.id + ' ' + row.error).slice(0, 350);
	} catch {
		/* The CLI may fail before producing a receipt. */
	}
	return 'Landing command failed: harness test units' + describeCheckFailure(result) + failure;
}

export async function runLandingCheck(
	runner: LandingCheckRunner,
	{ head, base }: { id: string; head: string; base: string },
	options?: LandingOptions
): Promise<CheckedReceipt> {
	const revision = await runnerRevision(runner, options);
	const fail = (detail: string, prerequisite: string) =>
		new LandingCheckFailure({ head, base, runnerRevision: revision, prerequisite, detail });
	await requireCandidateChecks(runner, head, fail);
	const packageJson = await runner.command('git', ['show', head + ':package.json']);
	const incompatible = gateIncompatibility({
		packageJson,
		head,
		revision,
		expected: options?.expectedCheck ?? LANDING_GATE_CHECK,
		fail
	});
	if (incompatible) throw incompatible;
	assertSharedCheckScript(packageJson);
	if (!(await runner.tryCommand('git', ['merge-base', '--is-ancestor', base, head])).ok)
		throw new CandidateBehindBaseError();
	const tree = await runner.command('git', ['rev-parse', head + '^{tree}']);
	const result = await runner.tryCommand(
		'bun',
		['src/cli/index.ts', 'test', 'units', '--commit', head, '--json'],
		options?.checkTimeoutMs ?? 600000
	);
	if (result.ok) return checkedOrFail(result.stdout, head, tree, fail);
	if (isBehindDefaultBranch(result.stdout)) throw new CandidateBehindBaseError();
	const detail = unitFailureDetail(result);
	throw fail(detail, landingFailurePrerequisite(detail, 'unit-gate'));
}

export async function ensureLandingChecked(
	_common: CommonTicket,
	target: { id: string; head: string; base: string; factoryChanges: boolean },
	_queue: LandingPort,
	git: LandingGit
) {
	await git.check(target.id, target.head, target.base);
}
