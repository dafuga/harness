// @harness-uid u_kw7hf3onif
import { ExpectedCliError } from '../../../core/errors';
import { readFileSync } from 'node:fs';
import type { Command } from 'commander';
import type {
	FactoryRunCliOptions,
	FactoryRunOptions,
	FactoryRunReceipt
} from './factoryRun.types';
import type { RemoteBuildHostRunOptions } from './factoryRunRemoteBuildHost.types';
import {
	probeRemoteBuildHost,
	runFactoryOnBuildHost,
	smokeRemoteBuildHost
} from './factoryRunRemoteBuildHost';
import { prepareRemoteBuildHost } from './factoryRunRemotePrepareHost';
import {
	parseRemoteReleaseCheckNames,
	runReleaseChecksOnBuildHost
} from './factoryRunRemoteReleaseChecks';
import { runFactory } from './factoryRunRunner';
import { prepareUiBuildRunInputs } from './factoryRunUiInputs';
import { ensureInitialLiveBuildReceipt } from './uiInitialBuildReceipt';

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
	>
): Record<string, unknown> {
	const pairs = (options.input ?? []).map((pair) => {
		const at = pair.indexOf('=');
		return at < 0 ? [pair, true] : [pair.slice(0, at), pair.slice(at + 1)];
	});
	const brief = { goal: options.goal, spec: options.spec, from: options.from };
	const item = { trackerItem: options.trackerItem };
	const flags = Object.entries({ ...brief, ...item }).filter(([, v]) => v !== undefined);
	return { ...readJsonFile(options.inputs), ...Object.fromEntries([...pairs, ...flags]) };
}

function summary(receipt: FactoryRunReceipt): string {
	const mode = receipt.mode === 'mock' ? 'MOCK' : 'live';
	const steps = receipt.steps.map((s) => {
		const model = s.winningModel ? ` [${s.winningModel}]` : '';
		const fb = s.fallback
			? ` (fallback ${s.fallback.status}: ${s.fallback.reason}${s.fallback.blockedReason ? ` — ${s.fallback.blockedReason}` : ''})`
			: '';
		return (
			`  ${s.stepId}: ${s.status}${s.attempts > 1 ? ` (${s.attempts} attempts)` : ''}${model}${fb}` +
			(s.error ? ` — ${s.error}` : '')
		);
	});
	const targets = Object.entries(receipt.targetCounts ?? {}).map(
		([name, c]) =>
			`${name}: ${c.passed}/${c.attempts}${c.fallbacks ? ` (${c.fallbacks} fallback)` : ''}`
	);
	return [
		`${receipt.name} flow ${receipt.flow} (${mode})${receipt.buildHost ? ` on ${receipt.buildHost}` : ''} — ${receipt.status}`,
		...steps,
		...(targets.length ? [`Targets: ${targets.join(', ')}`] : []),
		`Cost: $${receipt.costUsd.toFixed(4)} · Paid calls: ${receipt.paidCalls} · Outside actions: ${receipt.actions.length}${receipt.mode === 'mock' ? ' (recorded fakes)' : ''}`,
		`Receipt: ${receipt.receiptPath}`
	].join('\n');
}

/** Build identical remote options for --smoke and real --build-host calls; only `smoke` differs. */
export function remoteBuildOptions(
	options: FactoryRunCliOptions,
	name: string,
	cwd = process.cwd()
): RemoteBuildHostRunOptions & { smoke?: boolean } {
	if (!options.buildHost) {
		throw new ExpectedCliError("required option '--build-host <host>' not specified");
	}
	if (!options.out) {
		throw new ExpectedCliError("required option '--out <dir>' not specified");
	}
	const isResume = options.resume === true;
	const inputOptions = isResume && options.from ? { ...options, from: undefined } : options;
	const model =
		factoryCommandModel({ ...options, model: options.model ?? 'gemini-4-hydrogen:medium' }) ??
		'gemini-4-hydrogen:medium';
	return {
		host: options.buildHost,
		factoryName: name,
		outDir: options.out,
		model,
		modelReason: options.modelReason,
		expectedCommit: options.commit,
		flow: options.flow,
		planPath: options.plan,
		stepsDir: options.steps,
		findingsFile: options.reviewFindings ?? options.findingsFile,
		baseDir: options.base,
		trackerItem: options.trackerItem,
		resume: isResume,
		resumeFrom: isResume ? options.from : undefined,
		budgetUsd: options.budgetUsd ? Number(options.budgetUsd) : undefined,
		inputs: prepareUiBuildRunInputs(name, inputOptions),
		cwd,
		...(options.smoke ? { smoke: true } : {})
	};
}

/** Registers `harness build run-factory <name>`. */
export function registerFactoryRun(build: Command): void {
	build
		.command('run-factory <name>')
		.description('Run a built factory flow end to end and write run-receipt.json.')
		.option('--out <dir>', 'Output folder for run-receipt.json and written files.')
		.option('--build-host <host>', 'Run a Hydrogen build on a remote build host via tracker host-work ssh.')
		.option('--prepare-host <host>', 'Prepare or update ~/.cache/harness-remote-builds/repo on a remote build host.')
		.option('--commit <full-hash>', 'Explicit full 40/64-char commit hash for --build-host or --prepare-host (default: released ref slot-fix/combined-5).')
		.option('--dry-run', 'With --prepare-host: list what would be written without touching the remote host.')
		.option('--probe', 'Read-only check of --build-host under one lease (status only, no account data).')
		.option('--smoke', 'With --build-host: verify remote CLI, commit, tester host, staged files, and tracker item with 0 model calls.')
		.option('--prepare-ui-branch', 'Create initial live build/<item> receipt before UIBuildFactory if absent.')
		.option('--flow <name>', 'Flow to run (default: the first flow).')
		.option('--steps <dir>', 'Built steps folder (default: output/built-factories/<name>/steps).')
		.option('--plan <file>', 'factory.json (default: designs/factories/<name>/factory.json).')
		.option('--mock', 'Fake model and recorded outside actions: 0 paid calls, nothing changed.')
		.option('--resume', 'Resume from a stopped or finished run without re-running prior passed steps.')
		.option('--findings-file <path>', 'Coordinator review findings file injected verbatim into the first repair round when resuming.')
		.option('--review-findings <file>', 'Coordinator review findings file applied together with browser findings on --resume (marked source: coordinator in receipt).')
		.option('--budget-usd <amount>', 'Maximum model spend for the run.')
		.option('--goal <text>', 'Brief text.')
		.option('--spec <file>', 'Brief file.')
		.option('--from <item>', 'Brief from a tracker item (or step id to reopen from when used with --resume).')
		.option('--base <dir>', 'Rejected attempt folder (e.g. rejected/5) to use as starting code base when resuming code-part.')
		.option('--tracker-item <id>', 'Tracker item the run reports to.')
		.option('--input <key=value>', 'Extra run input (repeatable).', collect)
		.option('--inputs <file>', 'JSON file of run inputs.')
		.option('--fixture <file>', 'Mock model replies by step id: { "<step>": { "reply": {...} } }.')
		.option('--model <model>', 'Pin a single AI model rung (`model` or `model:effort`).')
		.option(
			'--model-reason <reason>',
			'Reason for selecting a non-Ember model (defaults to HARNESS_MODEL_REASON).'
		)
		.option(
			'--max-model <model>',
			'Cap the AI model ladder at <model> (or set HARNESS_FACTORY_MAX_MODEL).'
		)
		.option('--json', 'Print the run receipt as JSON.')
		.action(async (name: string, options: FactoryRunCliOptions) => {
			if (options.prepareHost) {
				if (!options.commit) {
					throw new ExpectedCliError('--prepare-host requires --commit <full-hash>.');
				}
				const result = await prepareRemoteBuildHost({
					host: options.prepareHost,
					commit: options.commit,
					dryRun: options.dryRun === true,
					cwd: process.cwd()
				});
				if (!result.ok) process.exitCode = 1;
				console.log(JSON.stringify(result, null, 2));
				return;
			}
			if (options.probe) {
				if (!options.buildHost) {
					throw new ExpectedCliError('--probe requires --build-host <host>.');
				}
				const result = await probeRemoteBuildHost(options.buildHost, { cwd: process.cwd() });
				if (!result.ok) process.exitCode = 1;
				console.log(JSON.stringify(result, null, 2));
				return;
			}
			if (!options.out) {
				throw new ExpectedCliError("required option '--out <dir>' not specified");
			}
			if (options.buildHost) {
				const remoteOpts = remoteBuildOptions(options, name);
				if (remoteOpts.smoke) {
					const result = await smokeRemoteBuildHost(remoteOpts);
					if (!result.ok) process.exitCode = 1;
					console.log(JSON.stringify(result, null, 2));
					return;
				}
				const receipt = await runFactoryOnBuildHost(remoteOpts);
				if (receipt.status === 'failed') process.exitCode = 1;
				console.log(options.json ? JSON.stringify(receipt, null, 2) : summary(receipt));
				return;
			}
			const isResume = options.resume === true;
			const inputOptions = isResume && options.from ? { ...options, from: undefined } : options;
			const isMock = options.mock === true || process.env.HARNESS_BUILD_MOCK === '1';
			const preparedInputs = prepareUiBuildRunInputs(name, inputOptions);
			if (options.prepareUiBranch && name === 'UIBuildFactory' && !isMock) {
				await ensureInitialLiveBuildReceipt(
					process.cwd(),
					String(preparedInputs.name ?? ''),
					preparedInputs
				);
			}
			const receipt = await runFactory(name, {
				root: process.cwd(),
				planPath: options.plan,
				stepsDir: options.steps,
				flow: options.flow,
				outDir: options.out,
				mock: isMock,
				stopBeforeModel: options.smoke === true,
				resume: isResume,
				resumeFrom: isResume ? options.from : undefined,
				baseDir: options.base,
				findingsFile: options.reviewFindings ?? options.findingsFile,
				reviewFindings: options.reviewFindings,
				budgetUsd: options.budgetUsd ? Number(options.budgetUsd) : undefined,
				model: factoryCommandModel(options),
				modelReason: options.modelReason,
				maxModel: options.maxModel,
				inputs: preparedInputs,
				fixture: readJsonFile(options.fixture) as FactoryRunOptions['fixture']
			});
			if (receipt.status === 'failed') process.exitCode = 1;
			console.log(options.json ? JSON.stringify(receipt, null, 2) : summary(receipt));
		});

	build
		.command('remote-checks')
		.description('Run release checks (tsc, sweep, preflight) on a remote build host under tracker host-work lease.')
		.requiredOption('--build-host <host>', 'Remote build host (e.g. harbor-mbp-2).')
		.option('--commit <full-hash>', 'Expected full commit hash (default: released ref slot-fix/combined-5).')
		.option('--checks <list>', 'Comma-separated checks: tsc,sweep,preflight (default: all).')
		.option('--json', 'Print check report as JSON.')
		.action(async (options: { buildHost: string; commit?: string; checks?: string; json?: boolean }) => {
			const report = await runReleaseChecksOnBuildHost({
				host: options.buildHost,
				expectedCommit: options.commit,
				checks: parseRemoteReleaseCheckNames(options.checks),
				cwd: process.cwd()
			});
			if (!report.ok) process.exitCode = 1;
			console.log(JSON.stringify(report, null, 2));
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

/** A mock may exercise a historical fixture ladder. A live command can only select subscription models. */
export function factoryCommandModel(options: { model?: string; mock?: boolean }) {
	if (options.mock || process.env.HARNESS_BUILD_MOCK === '1') return options.model;
	const model = options.model ?? 'gpt-6-luna';
	if (Object.hasOwn(SUBSCRIPTION_MODELS, model)) return SUBSCRIPTION_MODELS[model];
	const gemini = /^(gemini-4-(?:hydrogen|neon))(?::(low|medium|high|xhigh))?$/.exec(model);
	if (gemini) return `${gemini[1]}:${gemini[2] ?? 'medium'}`;
	const muse = /^(muse-ember-[\w.-]+)(?::(none|minimal|low|medium|high|xhigh|max|ultra))?$/i.exec(
		model
	);
	if (muse) return `${muse[1]}:${muse[2] ?? 'medium'}`;
	throw new ExpectedCliError(
		'Use gpt-6-luna or gpt-6.1-terra:low through ChatGPT, claude-haiku-5-5 through Claude Code, gemini-4-hydrogen / gemini-4-neon through Antigravity, or muse-ember-1.1 through Muse Code.'
	);
}
