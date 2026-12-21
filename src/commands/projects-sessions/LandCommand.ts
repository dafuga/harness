// @harness-uid u_f2ujfotg6p
import { buildTiming } from '../../utils/development-tooling/buildTiming';
import type { Command } from 'commander';
import { ExpectedCliError } from '../../core/development-tooling/errors';
import {
	LandFailedError,
	landPullRequest
} from '../../workflows/projects-sessions/landPullRequest';
import type { LandCommandFlags } from './LandCommand.types';
import type { LandDependencies } from '../../workflows/projects-sessions/land-pull-request/landPullRequest.types';

export class LandCommand {
	register(program: Command): void {
		program
			.command('land [pr]')
			.description('Test affected Harness units, squash-merge a PR, and record the result.')
			.option('--item <id>', 'Tracker item ID to record the landing result on.')
			.option('--skip-tests', 'Bypass unit tests and record tests skipped by <who>.')
			.option(
				'--accept-tolerances',
				'Accept visual design-match tolerance diffs while still running contract tests.'
			)
			.option('--by <who>', 'Actor recorded when --skip-tests or --accept-tolerances is used.')
			.option('--reason <text>', 'Why tests are skipped; needed for --mode land --skip-tests.')
			.option('--full', 'Bypass the unit result cache and test every affected unit.')
			.option('--pr-diff', 'Test only units affected by this PR diff (base..head).')
			.option(
				'--target <part...>',
				'Parts this PR builds. Each must reach its design target to land.'
			)
			.option(
				'--mode <mode>',
				'direct: merge into the batch branch after the changed parts pass. sweep: check the batch and merge it to main.'
			)
			.option('--batch <branch>', 'Batch branch for --mode direct and sweep.')
			.option('--share <mode>', 'Peer sharing mode: all or local.')
			.option('--repo <owner/name>', 'GitHub repository override (defaults to origin).')
			.option('--json', 'Print the structured landing receipt as JSON.')
			.action(async (prArg: string | undefined, flags: LandCommandFlags) => {
				process.exitCode = flags.mode
					? await runLandMode(prArg, flags)
					: await this.run(prArg ?? '', flags);
			});
	}

	async run(prArg: string, flags: LandCommandFlags = {}, deps?: LandDependencies): Promise<number> {
		const pr = parsePrNumber(prArg);
		const share = parseShareMode(flags.share);
		const controller = new AbortController();
		const abort = () => controller.abort();
		process.once('SIGINT', abort);
		process.once('SIGTERM', abort);
		try {
			const run = () =>
				landPullRequest(buildLandOptions(pr, flags, share, controller.signal), deps);
			const result =
				process.env.HARNESS_BUILD_LAND_TIMING === '1'
					? await buildTiming('land', run)
					: await run();
			console.log(flags.json ? JSON.stringify(result) : result.note);
			return 0;
		} catch (error) {
			return reportLandError(error, Boolean(flags.json));
		} finally {
			process.off('SIGINT', abort);
			process.off('SIGTERM', abort);
		}
	}
}

function parseLandMode(raw?: string): 'land' | 'direct' | 'sweep' {
	if (raw === 'land' || raw === 'direct' || raw === 'sweep') return raw;
	throw new ExpectedCliError(`Expected --mode land, direct or sweep, got "${raw}".`);
}

/** Batch landings run through LandFactory. */
async function runLandMode(pr: string | undefined, flags: LandCommandFlags): Promise<number> {
	const { runLandFactory } = await import('../development-tooling/factory-command/landFactoryRun');
	const mode = parseLandMode(flags.mode);
	const { item, skipTests, acceptTolerances, by, full } = flags;
	const options = {
		item,
		skipTests,
		acceptTolerances,
		by,
		full,
		skipReason: flags.reason,
		targets: flags.target
	};
	const request = { mode, pr, batchBranch: flags.batch, share: parseShareMode(flags.share) };
	const result = await runLandFactory({ ...request, ...options });
	console.log(flags.json ? JSON.stringify(result) : result.note);
	return result.status === 'merged' ? 0 : 1;
}

function buildLandOptions(
	pr: number,
	flags: LandCommandFlags,
	share: 'all' | 'local' | undefined,
	signal: AbortSignal
) {
	return {
		pr,
		item: flags.item,
		skipTests: Boolean(flags.skipTests),
		acceptTolerances: Boolean(flags.acceptTolerances),
		by: flags.by,
		full: Boolean(flags.full),
		prDiff: Boolean(flags.prDiff),
		targets: flags.target,
		share,
		repo: flags.repo,
		json: Boolean(flags.json),
		signal
	};
}

export function parsePrNumber(raw: string): number {
	const cleaned = raw.trim().replace(/^#/, '');
	if (!/^[1-9]\d{0,9}$/.test(cleaned)) {
		throw new ExpectedCliError(`Expected a PR number, got "${raw}".`);
	}
	return Number(cleaned);
}

function parseShareMode(raw?: string): 'all' | 'local' | undefined {
	if (raw === undefined) return undefined;
	if (raw === 'all' || raw === 'local') return raw;
	throw new ExpectedCliError(`Expected --share all or local, got "${raw}".`);
}

function reportLandError(error: unknown, json: boolean): number {
	if (error instanceof LandFailedError) {
		if (json) console.log(JSON.stringify(error.details));
		else console.error(error.message);
		return 1;
	}
	const message = error instanceof Error ? error.message : 'Landing failed';
	if (json) console.log(JSON.stringify({ status: 'error', message }));
	else console.error(message);
	return 1;
}
