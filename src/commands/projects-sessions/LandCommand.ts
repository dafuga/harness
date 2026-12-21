// @harness-uid u_f2ujfotg6p
import { buildTiming } from '../../utils/development-tooling/buildTiming';
import type { Command } from 'commander';
import { ExpectedCliError } from '../../core/development-tooling/errors';
import type { FactoryOutsideAdapter } from '../development-tooling/factory-command/factoryRun.types';
import type { LandCommandFlags } from './LandCommand.types';

/** Every landing runs LandFactory: one pull request to main, one to the batch branch, or the batch. */
export class LandCommand {
	register(program: Command): void {
		program
			.command('land [pr]')
			.description(
				'Test what a pull request changes, merge it if nothing got worse, and record it.'
			)
			.option(
				'--mode <mode>',
				'land: one pull request to main. direct: one to the batch branch. sweep: the batch to main.',
				'land'
			)
			.option('--batch <branch>', 'Batch branch for --mode direct and sweep.')
			.option('--item <id>', 'Tracker item ID to record the landing result on.')
			.option('--skip-tests', 'Land on main without tests. Needs --by and --reason.')
			.option(
				'--accept-tolerances',
				'Accept lower design scores of parts not targeted. Needs --by.'
			)
			.option('--by <who>', 'Who allowed --skip-tests or --accept-tolerances.')
			.option('--reason <text>', 'Why tests are skipped.')
			.option('--full', 'Check every unit instead of the affected ones.')
			.option(
				'--target <part...>',
				'Parts this pull request builds. Each must reach its design target to land.'
			)
			.option('--share <mode>', 'Where units run: all (this computer and its peer) or local.')
			.option('--json', 'Print the landing receipt as JSON.')
			.action(async (pr: string | undefined, flags: LandCommandFlags) => {
				process.exitCode = await this.run(pr, flags);
			});
	}

	async run(
		pr: string | undefined,
		flags: LandCommandFlags = {},
		outside?: FactoryOutsideAdapter
	): Promise<number> {
		const { runLandFactory } =
			await import('../development-tooling/factory-command/LandFactory/landFactoryRun');
		const { item, skipTests, acceptTolerances, by, full } = flags;
		const request = {
			...{ item, skipTests, acceptTolerances, by, full, pr },
			mode: parseLandMode(flags.mode ?? 'land'),
			batchBranch: flags.batch,
			skipReason: flags.reason,
			targets: flags.target,
			share: parseShareMode(flags.share)
		};
		const run = () => runLandFactory(request, outside);
		const timed = process.env.HARNESS_BUILD_LAND_TIMING === '1';
		const result = timed ? await buildTiming('land', run) : await run();
		if (flags.json) console.log(JSON.stringify(result));
		else if (result.status === 'merged') console.log(result.note);
		else console.error(result.note);
		return result.status === 'merged' ? 0 : 1;
	}
}

function parseLandMode(raw?: string): 'land' | 'direct' | 'sweep' {
	if (raw === 'land' || raw === 'direct' || raw === 'sweep') return raw;
	throw new ExpectedCliError(`Expected --mode land, direct or sweep, got "${raw}".`);
}

function parseShareMode(raw?: string): 'all' | 'local' | undefined {
	if (raw === undefined) return undefined;
	if (raw === 'all' || raw === 'local') return raw;
	throw new ExpectedCliError(`Expected --share all or local, got "${raw}".`);
}
