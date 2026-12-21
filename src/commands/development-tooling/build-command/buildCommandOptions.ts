import { buildTiming, timingDirectory } from '../../../utils/development-tooling/buildTiming';
import { Option, type Command } from 'commander';
import { collect } from '../factory-command/registerFactoryRun';
import { runUiCommand } from '../factory-command/uiCommandFactory';
import { previewBuild } from './previewBuild';
import type { BuildOptions } from './buildStages.types';

export function addBuildOptions(target: Command) {
	target
		.option('--verbose')
		.option('--video')
		.addOption(new Option('--design-tier <tier>').choices(['variant', 'page', 'core']))
		.addOption(new Option('--plan').conflicts(['design', 'dryRun']))
		.addOption(new Option('--design').conflicts(['plan', 'dryRun']))
		.option('--budget <file>', 'Performance budget JSON file.')
		.option('--benchmark-history <file>', 'Validated E2E history v1 JSONL file.')
		.option('--design-match-target <pct>', 'Target design match % (default 90).')
		.option('--design-match-max-rounds <n>', 'Max design match rounds (default 5).')
		.option('--dry-run', 'Preview the inventory without starting a factory.');
}

export function createUiTarget(command: Command, kind: string, mode: string) {
	return command
		.command(kind + ' <name>')
		.description('Run the UI ' + mode + ' factory.')
		.option('--json', 'Print the full receipt.')
		.option('--mock', 'Use offline factory adapters.')
		.option('--out <dir>', 'Folder for factory receipts and outputs.')
		.option('--input <key=value>', 'Extra factory input (repeatable).', collect)
		.option('--inputs <file>', 'JSON factory inputs.')
		.option('--fixture <file>', 'Offline step replies.')
		.option('--flow <name>', 'Named factory flow.')
		.option('--item <id>', 'Tracker item.')
		.option('--budget-usd <amount>', 'Maximum model spend.')
		.option('--model <model>', 'Pin the model.')
		.option('--max-model <model>', 'Cap the model ladder.')
		.option('--goal <text>', 'Brief.')
		.option('--from <item>', 'Use an existing request.')
		.option('--canvas <name>', 'Design canvas.')
		.option('--no-publish', 'Keep UI factory Git changes local.')
		.option('--manifest <path>', 'Path to the approved design manifest.')
		.option('--shared-only', 'Plan only shared parts.')
		.option('--parts <part...>', 'Named parts to build.')
		.option('--target <target>', 'Build target.')
		.option(
			'--mode <mode>',
			'Build mode. Use refine with pinned page measurements for local style repairs.'
		);
}

function printLegacyUiAliasHint(
	mode: 'design' | 'plan' | 'build',
	kind: 'component' | 'page' | 'feature'
) {
	const suffix = kind === 'page' ? '' : ` --kind ${kind}`;
	console.error(
		`Hint: \`harness ${mode} ${kind} <name>\` is an alias for \`harness ${mode} ui <name>${suffix}\`.`
	);
}

async function refinePage(name: string, targetKind: string, options: BuildOptions) {
	if (targetKind !== 'page' || options.plan || options.design)
		throw new Error('Refine is a page build.');
	const { refineExistingPage } = await import('./buildExistingUi');
	return refineExistingPage(name, options);
}

export async function executeUiModeAction(
	mode: 'design' | 'plan' | 'build',
	kind: 'ui' | 'component' | 'page' | 'feature',
	name: string,
	options: BuildOptions
) {
	if (kind !== 'ui') printLegacyUiAliasHint(mode, kind);
	const targetKind = kind === 'ui' ? (options.kind ?? 'page') : kind;
	if (mode === 'build' && targetKind === 'page' && (options.mode === 'refine' || !options.dryRun)) {
		const out = timingDirectory(options.out);
		return buildTiming(
			name,
			async () =>
				options.mode === 'refine'
					? refinePage(name, targetKind, options)
					: runUiCommand(targetKind, name, options),
			out
		);
	}
	const flags = mode === 'build' ? options : { ...options, [mode]: true };
	return flags.dryRun
		? previewBuild(targetKind, name, flags)
		: runUiCommand(targetKind, name, flags);
}
