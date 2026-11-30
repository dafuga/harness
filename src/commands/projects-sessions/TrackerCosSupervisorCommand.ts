// @harness-uid u_cjvtgedgks
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { parseArgs } from 'node:util';
import { TrackerCosSupervisorService } from '../../services/projects-sessions/TrackerCosSupervisorService';
import {
	cosSupervisorArguments,
	cosSupervisorDefaults
} from '../../services/projects-sessions/tracker-cos-supervisor/cosSupervisorOptions';
import { installCosLaunchAgent } from '../../services/projects-sessions/tracker-cos-supervisor/installCosLaunchAgent';
import { harnessSelfCommand } from './tracker-command/harnessSelfCommand';

const usage =
	'Usage: harness tracker cos-supervise [--status | --pause | --unpause | --install | --uninstall] [--session cos] [--directory <path>] [--name <Remote Control name>] [--model <id>] [--effort <level>] [--item <id>] [--claude <path>] [--tmux <path>] [--tmux-socket <name>] [--tracker <path>] [--state <path>] [--start-prompt <text>] [--resume-prompt <text>]';

export class TrackerCosSupervisorCommand {
	async run(args: string[]): Promise<number> {
		const input = parse(args);
		if (!input || input.help) {
			console[input ? 'log' : 'error'](usage);
			return input ? 0 : 2;
		}
		const options = cosSupervisorDefaults(input, homedir(), existsSync);
		try {
			if (input.install || input.uninstall) {
				const program = [...harnessSelfCommand(), 'tracker', 'cos-supervise'];
				const target = { program, args: cosSupervisorArguments(input) };
				console.log(await installCosLaunchAgent(options, target, Boolean(input.uninstall)));
				return 0;
			}
			return await check(new TrackerCosSupervisorService(options), input);
		} catch (error) {
			console.error(`cos-supervisor ${new Date().toISOString()}: ${(error as Error).message}`);
			return 1;
		}
	}
}

async function check(
	supervisor: TrackerCosSupervisorService,
	input: NonNullable<ReturnType<typeof parse>>
): Promise<number> {
	const signal = AbortSignal.timeout(5 * 60_000);
	if (input.pause || input.unpause) {
		supervisor.pause(Boolean(input.pause));
		console.log(input.pause ? 'cos-supervisor paused' : 'cos-supervisor resumed');
		return 0;
	}
	if (input.status) {
		console.log(JSON.stringify(await supervisor.inspect(signal)));
		return 0;
	}
	const report = await supervisor.tick(signal);
	// This runs every minute, so a healthy session writes nothing to the log.
	if (report.status !== 'alive')
		console.log(`cos-supervisor ${new Date().toISOString()}: ${JSON.stringify(report)}`);
	return report.status === 'failed' ? 1 : 0;
}

function parse(args: string[]) {
	const text = { type: 'string' } as const;
	const toggle = { type: 'boolean' } as const;
	try {
		return parseArgs({
			args,
			options: {
				session: text,
				directory: text,
				name: text,
				model: text,
				effort: text,
				item: text,
				claude: text,
				tmux: text,
				'tmux-socket': text,
				tracker: text,
				state: text,
				'start-prompt': text,
				'resume-prompt': text,
				status: toggle,
				pause: toggle,
				unpause: toggle,
				install: toggle,
				uninstall: toggle,
				help: { type: 'boolean', short: 'h' }
			}
		}).values;
	} catch {
		return undefined;
	}
}
