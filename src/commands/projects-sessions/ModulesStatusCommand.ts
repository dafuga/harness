// @harness-uid u_sa3mw6rgd3
import { Command, CommanderError } from 'commander';
import { ModuleStatusService } from '../../services/projects-sessions/ModuleStatusService';
import { formatModuleStatus } from '../../services/projects-sessions/module-status-service/formatModuleStatus';

interface StatusFlags {
	json?: boolean;
	harnessRoot?: string;
	harborRoot?: string;
	harnessPlan?: string;
	harborPlan?: string;
	harnessQueue?: string[];
	harborQueue?: string[];
}

export class ModulesStatusCommand {
	register(program: Command): void {
		const modules = program.command('modules').description('Inspect fleet module progress.');
		this.options(modules.command('status'));
	}

	async run(args: string[]): Promise<number> {
		const tracker = this.options(new Command('tracker modules')).exitOverride();
		try {
			await tracker.parseAsync(args, { from: 'user' });
			return 0;
		} catch (error) {
			if (error instanceof CommanderError) return error.exitCode;
			throw error;
		}
	}

	private options(command: Command): Command {
		return command
			.description('Report Harness and Harbor module contracts, builds and delivery.')
			.option('--json', 'Print the status and source revisions as JSON.')
			.option('--harness-root <path>', 'Local Harness source repository.')
			.option('--harbor-root <path>', 'Local Harbor App source repository.')
			.option('--harness-plan <ref>', 'Local Harness contract plan revision (defaults to main).')
			.option('--harbor-plan <ref>', 'Local Harbor contract plan revision (defaults to main).')
			.option(
				'--harness-queue <[device=]path>',
				'Harness queue replica (repeatable).',
				collectQueue
			)
			.option('--harbor-queue <[device=]path>', 'Harbor queue replica (repeatable).', collectQueue)
			.action(printStatus);
	}
}

const collectQueue = (value: string, previous: string[] = []) => [...previous, value];

async function printStatus(flags: StatusFlags): Promise<void> {
	const service = new ModuleStatusService({
		harness: { root: flags.harnessRoot, planRef: flags.harnessPlan, queues: flags.harnessQueue },
		harbor: { root: flags.harborRoot, planRef: flags.harborPlan, queues: flags.harborQueue }
	});
	const status = await service.read();
	console.log(flags.json ? JSON.stringify(status) : formatModuleStatus(status));
}
