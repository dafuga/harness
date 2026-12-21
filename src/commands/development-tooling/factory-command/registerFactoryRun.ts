// @harness-uid u_kw7hf3onif
import { ExpectedCliError } from '../../../core/errors';
import { readFileSync } from 'node:fs';
import type { Command } from 'commander';
import type {
	FactoryRunCliOptions,
	FactoryRunOptions,
	FactoryRunReceipt
} from './factoryRun.types';
import { prepareUiBuildRunInputs } from './factoryRunUiInputs';
import { formatDesignMatchSummaryLines } from './factoryRunUiDesignMatchStore';
import { runFactory } from './factoryRunRunner';

export function collect(value: string, previous: string[] = []) {
	return [...previous, value];
}

export function readJsonFile(path?: string) {
	return path ? (JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>) : {};
}

/** Run inputs: --inputs file, then --input key=value pairs, then the brief flags. */
export function runInputs(
	options: Partial<
		Pick<FactoryRunCliOptions, 'inputs' | 'input' | 'goal' | 'from' | 'spec' | 'trackerItem'>
	>,
	pin = readJsonFile(options.inputs)
): Record<string, unknown> {
	const pairs = (options.input ?? []).map((pair) => {
		const at = pair.indexOf('=');
		return at < 0 ? [pair, true] : [pair.slice(0, at), pair.slice(at + 1)];
	});
	const brief = { goal: options.goal, spec: options.spec, from: options.from };
	const item = { trackerItem: options.trackerItem };
	const flags = Object.entries({ ...brief, ...item }).filter(([, v]) => v !== undefined);
	return { ...pin, ...Object.fromEntries([...pairs, ...flags]) };
}

function summary(receipt: FactoryRunReceipt): string {
	const mode = receipt.mode === 'mock' ? 'MOCK' : 'live';
	const steps = receipt.steps.map(
		(s) =>
			`  ${s.stepId}: ${s.status}${s.attempts > 1 ? ` (${s.attempts} attempts)` : ''}` +
			(s.error ? ` — ${s.error}` : '')
	);
	return [
		`${receipt.name} flow ${receipt.flow} (${mode}) — ${receipt.status}`,
		...steps,
		...formatDesignMatchSummaryLines(receipt.designMatch ?? []),
		`Cost: $${receipt.costUsd.toFixed(4)} · Paid calls: ${receipt.paidCalls} · Outside actions: ${receipt.actions.length}${receipt.mode === 'mock' ? ' (recorded fakes)' : ''}`,
		`Receipt: ${receipt.receiptPath}`
	].join('\n');
}

function runRequest(name: string, options: FactoryRunCliOptions) {
	const mock = options.mock === true || process.env.HARNESS_BUILD_MOCK === '1';
	const ui = name === 'UIBuildFactory';
	if (options.prepareUiBranch && !ui)
		throw new ExpectedCliError('--prepare-ui-branch requires UIBuildFactory.');
	const prepare = ui && options.prepareUiBranch === true && !mock;
	const pin = readJsonFile(options.inputs);
	const merged = runInputs(options, pin);
	const inputs = ui ? prepareUiBuildRunInputs(pin, merged, prepare) : merged;
	return { mock, inputs, ...(prepare ? { uiProjectRoot: process.cwd() } : {}) };
}

/** Registers `harness build run-factory <name>`. */
export function registerFactoryRun(build: Command): void {
	build
		.command('run-factory <name>')
		.description('Run a built factory flow end to end and write run-receipt.json.')
		.requiredOption('--out <dir>', 'Output folder for run-receipt.json and written files.')
		.option('--prepare-ui-branch', 'Initialize a pinned live UI build branch if absent.')
		.option('--flow <name>', 'Flow to run (default: the first flow).')
		.option('--steps <dir>', 'Built steps folder (default: output/built-factories/<name>/steps).')
		.option('--plan <file>', 'factory.json (default: designs/factories/<name>/factory.json).')
		.option('--mock', 'Fake model and recorded outside actions: 0 paid calls, nothing changed.')
		.option('--budget-usd <amount>', 'Maximum model spend for the run.')
		.option('--goal <text>', 'Brief text.')
		.option('--spec <file>', 'Brief file.')
		.option('--from <item>', 'Brief from a tracker item.')
		.option('--tracker-item <id>', 'Tracker item the run reports to.')
		.option('--input <key=value>', 'Extra run input (repeatable).', collect)
		.option('--inputs <file>', 'JSON file of run inputs.')
		.option('--fixture <file>', 'Mock model replies by step id: { "<step>": { "reply": {...} } }.')
		.option('--model <model>', 'Pin a single AI model rung (`model` or `model:effort`).')
		.option(
			'--max-model <model>',
			'Cap the AI model ladder at <model> (or set HARNESS_FACTORY_MAX_MODEL).'
		)
		.option('--json', 'Print the run receipt as JSON.')
		.action(async (name: string, options: FactoryRunCliOptions) => {
			const receipt = await runFactory(name, {
				root: process.cwd(),
				planPath: options.plan,
				stepsDir: options.steps,
				flow: options.flow,
				outDir: options.out,
				...runRequest(name, options),
				budgetUsd: options.budgetUsd ? Number(options.budgetUsd) : undefined,
				model: factoryCommandModel(options),
				maxModel: options.maxModel,
				fixture: readJsonFile(options.fixture) as FactoryRunOptions['fixture']
			});
			if (receipt.status === 'failed') process.exitCode = 1;
			console.log(options.json ? JSON.stringify(receipt, null, 2) : summary(receipt));
		});
}

const SUBSCRIPTION_MODELS: Record<string, string> = {
	'claude-haiku-5-5': 'claude-haiku-5-5:medium',
	'claude-haiku-5-5:medium': 'claude-haiku-5-5:medium',
	'gpt-6-luna': 'gpt-6-luna:medium',
	'gpt-6-luna:medium': 'gpt-6-luna:medium',
	'gpt-6.1-terra': 'gpt-6.1-terra:low',
	'gpt-6.1-terra:low': 'gpt-6.1-terra:low'
};

function matchProviderModel(model: string): string | undefined {
	if (model === 'gemini-helium-high') return 'gemini-helium:high';
	const claude = /^(claude-(?:haiku|sonnet|opus)-[\w.-]+)(?::(low|medium|high|max))?$/i.exec(model);
	if (claude) return `${claude[1]}:${claude[2] ?? 'medium'}`;
	const gemini = /^(gemini-4-(?:hydrogen|neon)|gemini-helium)(?::(low|medium|high|xhigh))?$/.exec(
		model
	);
	if (gemini) return `${gemini[1]}:${gemini[2] ?? 'medium'}`;
	const muse = /^(muse-ember-[\w.-]+)(?::(none|minimal|low|medium|high|xhigh|max|ultra))?$/i.exec(
		model
	);
	return muse ? `${muse[1]}:${muse[2] ?? 'medium'}` : undefined;
}

/** A mock may exercise a historical fixture ladder. A live command can only select subscription models. */
export function factoryCommandModel(options: { model?: string; mock?: boolean }) {
	if (options.mock || process.env.HARNESS_BUILD_MOCK === '1') return options.model;
	const model = options.model ?? 'gpt-6-luna';
	if (Object.hasOwn(SUBSCRIPTION_MODELS, model)) return SUBSCRIPTION_MODELS[model];
	const matched = matchProviderModel(model);
	if (matched) return matched;
	throw new ExpectedCliError(
		'Use gpt-6-luna or gpt-6.1-terra:low through ChatGPT, claude-haiku-5-5 / claude-sonnet-5-5 / claude-opus-5-5 through Claude Code, gemini-4-hydrogen / gemini-4-neon / gemini-helium-high through Antigravity, or muse-ember-1.1 through Muse Code.'
	);
}
