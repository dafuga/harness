// @harness-uid u_rgpcd55ski
import type { Command } from 'commander';
import { formatFactoryOptimizeStatus } from './optimize-command/formatFactoryOptimizeStatus';
import type { FactoryOptimizeCliOptions } from './optimize-command/factoryOptimizeStatus.types';
import { readFactoryOptimizeStatus } from './optimize-command/readFactoryOptimizeStatus';

/** Registers `harness optimize`: shows which factory steps need optimizing (map #1463). */
export class OptimizeCommand {
	register(program: Command): void {
		const optimize = program
			.command('optimize')
			.description('Make factories cheaper and faster over time without lowering their proof.');
		optimize
			.command('factory <name>')
			.description("Show each step's optimizer status from its recorded runs and ledger.")
			.option('--root <path>', 'Project root.', process.cwd())
			.option('--json', 'Print the report as JSON.')
			.action(async (name: string, options: { root: string; json?: boolean }) => {
				console.log(await this.run(name, options));
			});
	}

	/** The status report for one factory, as a table or JSON. */
	async run(name: string, options: FactoryOptimizeCliOptions): Promise<string> {
		const report = await readFactoryOptimizeStatus(options.root, name);
		return options.json ? JSON.stringify(report, null, 2) : formatFactoryOptimizeStatus(report);
	}
}
