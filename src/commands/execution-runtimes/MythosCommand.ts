// @harness-uid u_xjeoailnit
import { Argument, InvalidArgumentError, type Command } from 'commander';
import type { MythosAction } from '../../workflows/execution-runtimes/runMythos.types';
import type { MythosCommandOptions } from './MythosCommand.types';

/** `harness mythos`: isolated Canada VPN Claude Code runner with secret-store 7-day keys. */
export class MythosCommand {
	register(program: Command): void {
		const mythos = program
			.command('mythos')
			.description('Run Claude Code Mythos inside an isolated Canada VPN container.')
			.option('-p, --prompt <text>', 'Run one non-interactive Mythos prompt.')
			.option('--model <id>', 'Claude model identifier (defaults to claude-mythos-5-2).')
			.option('--cwd <path>', 'Working directory inside the container.')
			.option('--state-dir <path>', 'Override Mythos state directory.')
			.action(async (options: MythosCommandOptions, command: Command) => {
				await dispatch('run', command.args, options);
			});

		this.registerRunnerActions(mythos);
		this.registerRotationActions(mythos);
		this.registerStoreActions(mythos);
	}

	private registerRunnerActions(mythos: Command): void {
		mythos
			.command('run [args...]')
			.description(
				'Run Claude Code with ANTHROPIC_API_KEY from the store inside the CA VPN runner.'
			)
			.allowUnknownOption()
			.option('-p, --prompt <text>', 'Run one non-interactive Mythos prompt.')
			.option('--model <id>', 'Claude model identifier (defaults to claude-mythos-5-2).')
			.option('--cwd <path>', 'Working directory inside the container.')
			.option('--state-dir <path>', 'Override Mythos state directory.')
			.action((args: string[], options: MythosCommandOptions) => dispatch('run', args, options));
		mythos
			.command('setup')
			.description('Start the isolated Colima VM, Canada VPN tunnel, and Mythos runner image.')
			.option('--download-kbps <number>', 'Image build download cap.', positiveInt, 10_000)
			.option('--disk-image <file>', 'Pre-downloaded Colima disk image.')
			.option('--state-dir <path>', 'Override Mythos state directory.')
			.action((options: MythosCommandOptions) => dispatch('setup', [], options));
		mythos
			.command('status')
			.description('Report VPN exit country, host exit country, and key metadata.')
			.option('--state-dir <path>', 'Override Mythos state directory.')
			.action((options: MythosCommandOptions) => dispatch('status', [], options));
		mythos
			.command('down')
			.description('Stop and remove the Mythos runner and VPN containers.')
			.action((options: MythosCommandOptions) => dispatch('down', [], options));
	}

	private registerRotationActions(mythos: Command): void {
		mythos
			.command('rotate')
			.description(
				'Rotate the 7-day Mythos API key via Console/broker, verify readback, and revoke old key.'
			)
			.option('--force', 'Rotate even outside the renewal window.')
			.option('--if-due', 'Only rotate when due before expiry (for scheduled broker jobs).')
			.option('--cdp-url <url>', 'Attach to an existing CDP endpoint routed via CA proxy.')
			.option('--profile-dir <path>', 'Persistent Playwright profile directory.')
			.option('--state-dir <path>', 'Override Mythos state directory.')
			.action((options: MythosCommandOptions) => dispatch('rotate', [], options));
		mythos
			.command('schedule')
			.description('Install, inspect, or remove the weekly auto-rotation LaunchAgent.')
			.addArgument(new Argument('<op>').choices(['install', 'status', 'uninstall']))
			.option('--state-dir <path>', 'Override Mythos state directory.')
			.action((op: string, options: MythosCommandOptions) => dispatch('schedule', [], options, op));
	}

	private registerStoreActions(mythos: Command): void {
		mythos
			.command('store-key')
			.description('Store a 7-day workspace API key from stdin into the secret store.')
			.option('--key-id <id>', 'Non-secret Anthropic key ID for receipt tracking.')
			.option('--state-dir <path>', 'Override Mythos state directory.')
			.action((options: MythosCommandOptions) => dispatch('store-key', [], options));
		mythos
			.command('store-nordvpn')
			.description('Store NordVPN JSON service/WireGuard credentials from stdin.')
			.option('--state-dir <path>', 'Override Mythos state directory.')
			.action((options: MythosCommandOptions) => dispatch('store-nordvpn', [], options));
	}
}

async function dispatch(
	action: MythosAction,
	args: string[],
	options: MythosCommandOptions,
	scheduleOp?: string
): Promise<void> {
	const { runMythos } = await import('../../workflows/execution-runtimes/runMythos');
	process.exitCode = await runMythos({
		action,
		args,
		scheduleOp,
		...options
	});
}

function positiveInt(value: string): number {
	const parsed = Number(value);
	if (!Number.isInteger(parsed) || parsed < 1 || parsed > 100_000) {
		throw new InvalidArgumentError('Use a positive whole number.');
	}
	return parsed;
}
