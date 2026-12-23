// @harness-uid u_4iw26ey5fg
import { Command, Help } from 'commander';
import { sdkPackage } from '../utils/development-tooling/buildStamp';
import { commandHelp } from './commandHelp';
import { commandLoaders } from './commandLoaders';

/** Load only the selected family while preserving cheap, complete root help. */
export async function loadCliProgram(args: readonly string[]): Promise<Command> {
	const program = new Command()
		.name('harness')
		.description('Opinionated Rails-inspired coding harnesses for humans and agents.')
		.version(sdkPackage.version);
	const token = args[0] === 'help' ? args[1] : args[0];
	const selected = commandHelp.find((row) => row.name === token || row.aliases.includes(token));
	const family = selected?.name === 'plugin' ? 'module' : selected?.name;
	const defaultHelp = new Help();
	program.configureHelp({
		subcommandTerm: (command) =>
			command.parent === program
				? (commandHelp.find((row) => row.name === command.name())?.term ??
					defaultHelp.subcommandTerm(command))
				: defaultHelp.subcommandTerm(command)
	});
	for (const row of commandHelp) {
		if (row.name === family || (row.name === 'plugin' && family === 'module')) {
			if (row.name !== 'plugin')
				await commandLoaders[row.name as keyof typeof commandLoaders](program);
		} else {
			program.command(row.signature).description(row.description).aliases(row.aliases);
		}
	}
	if (family && ['design', 'plan', 'build', 'test'].includes(family)) {
		const { factoryAiModelConfig } =
			await import('../configs/agents-providers/factoryAiModelConfig');
		const selectedCommand = program.commands.find((command) => command.name() === family);
		if (selectedCommand) configureWorkflow(selectedCommand, factoryAiModelConfig.model);
	}
	return program;
}

export function configureWorkflow(selectedCommand: Command, model: string) {
	const family = selectedCommand.name();
	if (family === 'plan') {
		selectedCommand
			.command('configure <page>')
			.description('Inspect or configure workspace page access. Preview by default.')
			.option('--read <names>', 'Comma-separated snapshot fields. Use none for an empty list.')
			.option(
				'--records <grants>',
				'Comma-separated record grants such as read.tasks.status,write.tasks.status.'
			)
			.option('--queries <names>', 'Registered read operations, comma-separated or none.')
			.option('--write <names>', 'Registered actions, comma-separated or none.')
			.option(
				'--user <account>',
				'Narrow access for one account. Other pages are denied unless listed.'
			)
			.option('--entry <file>', 'Register an existing Svelte entry for this design.')
			.option('--scope <scope>', 'Workspace or project scope for a new page.')
			.option(
				'--bind <operation>',
				'Register an existing Hub service in the same update as its permission.'
			)
			.option('--route <path>', 'Service route such as /api/schedules.')
			.option('--method <verb>', 'GET, POST or DELETE for --bind.')
			.option('--params <names>', 'Allowed query arguments for --bind.')
			.option('--apply', 'Write the reviewed changes. Omit to preview.')
			.option('--json', 'Print the result as JSON.')
			.action(async (page: string, opts) => {
				const { configurePage } = await import('../../scripts/UIBuildFactory.workspace');
				const result = configurePage(selectedCommand.opts().root ?? process.cwd(), page, opts);
				console.log(JSON.stringify(result, null, 2));
			});
	}
	if (family === 'plan')
		selectedCommand
			.command('database [field]')
			.description('Inspect or plan database field permissions and post-commit factories.')
			.option('--read <rule>', 'owner, role.<name> or never')
			.option('--write <rule>', 'owner, role.<name> or never')
			.option('--account <id>', 'Assign roles for the verified account')
			.option('--roles <names>', 'Comma-separated roles or none')
			.option('--on <events>', 'Comma-separated added, changed, deleted')
			.option('--factory <name>', 'Registered server factory for the selected events')
			.option('--remove', 'Remove this factory binding for the selected events')
			.option('--apply', 'Save the reviewed database plan')
			.option('--json', 'Print the result as JSON')
			.action(async (field: string | undefined, opts) => {
				const { configureDatabase } = await import('../../scripts/UIBuildFactory.workspace');
				console.log(
					JSON.stringify(
						configureDatabase(selectedCommand.opts().root ?? process.cwd(), field, opts),
						null,
						2
					)
				);
			});

	if (family === 'plan' || family === 'build') {
		const compose = selectedCommand
			.command('compose <page>')
			.description('Use a saved composition in this local experiment.')
			.option('--json', 'Print the result as JSON.');
		if (family === 'build') compose.option('--plan <file>', 'Use a saved or exported plan.');
		compose.action(async (page: string, options) => {
			const { composeWorkflow } = await import('../../scripts/UIBuildFactory.workflow');
			await composeWorkflow(family, page, options, selectedCommand.opts().root);
		});
	}
	setFactoryDefault(selectedCommand, model);
}

// Only commands that actually accept a model participate. Keep recorded mock ladders intact.
function setFactoryDefault(command: Command, model: string) {
	for (const child of command.commands) setFactoryDefault(child, model);
	for (const option of command.options) {
		if (option.long !== '--model' && option.long !== '--plan-model') continue;
		const key = option.attributeName();
		option.description = 'Choose a subscription model (default: ' + model + ').';
		command.hook('preAction', () => {
			const source = command.getOptionValueSource(key);
			if (command.opts().mock || process.env.HARNESS_BUILD_MOCK === '1') return;
			if (!source || source === 'default') command.setOptionValueWithSource(key, model, 'default');
		});
	}
}
