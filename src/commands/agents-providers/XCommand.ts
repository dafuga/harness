// @harness-uid u_75sc74vto3
import { InvalidArgumentError, Option, type Command } from 'commander';
import type { XFeedCommandOptions } from './XCommand.types';

/** `harness x feed`: read-only X feed command for agents and operators. */
export class XCommand {
	register(program: Command): void {
		const group = program.command('x').description('Read-only X feed tools.');
		group
			.command('feed')
			.description('Read posts from X feeds.')
			.addOption(
				new Option('--source <source>', 'Feed source to read.')
					.choices(['following', 'forYou', 'mentions', 'all'])
					.default('all')
			)
			.option('--since <window>', 'Only include posts since duration (e.g. 24h) or ISO timestamp.')
			.option('--limit <n>', 'Maximum number of posts to return.', parseLimit)
			.option('--fresh', 'Request a refresh subject to the 15-minute cooldown.')
			.option('--json', 'Output structured JSON.')
			.action(runFeed);
	}
}

async function runFeed(options: XFeedCommandOptions): Promise<void> {
	const { runXFeed } = await import('../../workflows/agents-providers/runXFeed');
	process.exitCode = await runXFeed(options);
}

function parseLimit(value: string): number {
	const parsed = Number(value);
	if (!Number.isInteger(parsed) || parsed < 1 || parsed > 200) {
		throw new InvalidArgumentError('Use a whole number from 1 to 200.');
	}
	return parsed;
}
