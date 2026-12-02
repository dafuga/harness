// @harness-uid u_kw7hf3onif
import { Option, type Command } from 'commander';
import { manageBuild, startBuild } from './build-command/mockBuild';
import type { BuildOptions } from './build-command/buildStages.types';

export class BuildCommand {
	register(program: Command) {
		const build = program
			.command('build')
			.description('Design, review and build a page, component or feature.');
		for (const kind of ['component', 'page', 'feature'] as const) {
			build
				.command(kind + ' <name>')
				.option('--goal <text>', 'What to create or change.')
				.option('--from <item>', 'Use an existing tracker request.')
				.option('--budget-usd <amount>', 'Maximum total model spend.')
				.addOption(new Option('--design-tier <tier>').choices(['variant', 'page', 'core']))
				.option('--video', 'Include a walkthrough.')
				.option('--dry-run', 'Show the stages and estimate.')
				.option('--mock', 'Use the offline fixture adapters.')
				.action((name: string, options: BuildOptions) =>
					this.print(startBuild(kind, name, options))
				);
		}
		for (const action of ['status', 'continue', 'cancel']) {
			const step = build.command(action + ' <item>').option('--mock', 'Use the offline tracker.');
			if (action === 'status') step.option('--json', 'Print the build receipt as JSON.');
			if (action === 'continue')
				step.option('--mock-review <item>', 'Simulate approval for this offline item.');
			step.action((item: string, options: { mock?: boolean; mockReview?: string }) =>
				this.print(manageBuild(action, item, options.mock, options.mockReview))
			);
		}
	}

	private print(result: ReturnType<typeof startBuild>) {
		console.log(JSON.stringify(result, null, 2));
		if ('status' in result && result.status === 'blocked') process.exitCode = 1;
	}
}
