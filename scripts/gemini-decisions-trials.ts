// @harness-uid u_nsvdrl2bs3
import { ExpectedCliError } from '../src/core/errors';
import { runEyeChecksTrial } from './gemini-decisions-trials/eyeChecksTrial';
import { runFlagTriageTrial } from './gemini-decisions-trials/flagTriageTrial';
import { formatTrialReportMarkdown } from './gemini-decisions-trials/metrics';
import type {
	ParsedTrialArgs,
	TrialName,
	TrialRunOptions,
	TrialSideBySideReport
} from './gemini-decisions-trials/metrics.types';
import { runModelPickTrial } from './gemini-decisions-trials/modelPickTrial';

export function parseTrialArgs(argv: readonly string[]): ParsedTrialArgs {
	let trial: TrialName | 'all' = 'all';
	let live = false;
	let json = false;
	let maxRunUsd: number | undefined;

	for (let i = 0; i < argv.length; i += 1) {
		const arg = argv[i];
		if (arg === '--live') live = true;
		else if (arg === '--json') json = true;
		else if (arg === '--trial' && argv[i + 1]) {
			const next = argv[++i];
			if (
				next === 'all' ||
				next === 'eye-checks' ||
				next === 'model-pick' ||
				next === 'flag-triage'
			) {
				trial = next;
			} else {
				throw new ExpectedCliError(
					`Unknown trial "${next}". Expected all|eye-checks|model-pick|flag-triage.`
				);
			}
		} else if (arg === '--max-usd' && argv[i + 1]) {
			maxRunUsd = Number(argv[++i]);
		}
	}
	return { trial, live, json, maxRunUsd };
}

export async function runSelectedTrials(
	parsed: ParsedTrialArgs,
	options: Omit<TrialRunOptions, 'live' | 'maxRunUsd'> = {}
): Promise<TrialSideBySideReport[]> {
	if (parsed.live && !(options.apiKey ?? process.env.GEMINI_API_KEY)) {
		throw new ExpectedCliError('Live mode (--live) requires GEMINI_API_KEY from Harness Vault.');
	}
	const runOpts: TrialRunOptions = { ...options, live: parsed.live, maxRunUsd: parsed.maxRunUsd };
	const targets: TrialName[] =
		parsed.trial === 'all' ? ['eye-checks', 'model-pick', 'flag-triage'] : [parsed.trial];
	const reports: TrialSideBySideReport[] = [];
	for (const name of targets) {
		if (name === 'eye-checks') reports.push(await runEyeChecksTrial(runOpts));
		else if (name === 'model-pick') reports.push(await runModelPickTrial(runOpts));
		else reports.push(await runFlagTriageTrial(runOpts));
	}
	return reports;
}

async function main(): Promise<void> {
	const parsed = parseTrialArgs(process.argv.slice(2));
	const reports = await runSelectedTrials(parsed);
	if (parsed.json) {
		console.log(JSON.stringify(reports, null, 2));
		return;
	}
	console.log(reports.map(formatTrialReportMarkdown).join('\n\n'));
}

const isEntrypoint = import.meta.url === `file://${process.argv[1]}`;
if (isEntrypoint) {
	main().catch((error: unknown) => {
		console.error(error instanceof Error ? error.message : String(error));
		process.exitCode = 1;
	});
}
