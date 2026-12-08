// @harness-uid u_rgpcd55ski
import type { Command } from 'commander';
import type { FactoryOptimizeCliOptions } from './optimize-command/factoryOptimizeStatus.types';
import { formatFactoryOptimizePass } from './optimize-command/formatFactoryOptimizePass';
import { formatFactoryOptimizeStatus } from './optimize-command/formatFactoryOptimizeStatus';
import { readFactoryOptimizeStatus } from './optimize-command/readFactoryOptimizeStatus';
import { runFactoryOptimizePass } from './optimize-command/runFactoryOptimizePass';

/** Registers `harness optimize`: shows factory step status, or runs one optimizer pass (map #1463). */
export class OptimizeCommand {
	register(program: Command): void {
		const optimize = program
			.command('optimize')
			.description('Make factories cheaper and faster over time without lowering their proof.');
		optimize
			.command('factory <name>')
			.description("Show each step's optimizer status, or run one pass with --pass.")
			.option('--root <path>', 'Project root.', process.cwd())
			.option('--json', 'Print the report as JSON.')
			.option('--pass', 'Try one cheaper model on one step and keep or revert it.')
			.option('--mock', 'Run the pass on the mock trial model (the default and only mode in v1).')
			.option('--live', 'Run trials on the real model (refused in v1).')
			.action(async (name: string, options: FactoryOptimizeCliOptions) => {
				console.log(await this.run(name, options));
			});
	}

	/** The status report, or one pass with `pass`, as text or JSON. */
	async run(name: string, options: FactoryOptimizeCliOptions): Promise<string> {
		if (options.pass) {
			const pass = await runFactoryOptimizePass(name, options);
			return options.json ? JSON.stringify(pass, null, 2) : formatFactoryOptimizePass(pass);
		}
		const report = await readFactoryOptimizeStatus(options.root, name);
		return options.json ? JSON.stringify(report, null, 2) : formatFactoryOptimizeStatus(report);
	}
}
