// @harness-uid u_kw7hf3onif
import type { Command } from 'commander';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { ExpectedCliError } from '../../../core/errors';
import { rejudgeBundles } from './eyeRejudge';
import { flipSheet } from './eyeRejudgeSheet';
import {
	rejudgeReviewerLine,
	rejudgeTable,
	rejudgeTotals,
	rejudgeTotalsLine
} from './eyeRejudgeTable';
import { eyeReviewerFrom } from './part-tester/partEyeMock';
import type { EyeReviewer } from './part-tester/partEyeReview.types';
import type { EyeRejudgeOptions, RejudgePlace, RejudgeResults } from './eyeRejudge.types';

/** The most one review may cost, and how long a re-judge waits for one. */
const reviewUsd = 0.5;
const reviewMs = 300_000;

function budgetOf(asked: string | undefined): number {
	const budget = Number(asked ?? 1);
	if (!Number.isFinite(budget) || budget <= 0)
		throw new ExpectedCliError('--budget-usd must be a positive number.');
	return budget;
}

/**
 * The run's reviewer, held to the run's budget: once the reviews paid for reach it, no further
 * review is started, and the bundles left are reported as not reviewable.
 */
function budgetedReviewer(options: EyeRejudgeOptions, place: RejudgePlace): EyeReviewer {
	const budget = budgetOf(options.budgetUsd);
	let spent = 0;
	const limits = { budgetUsd: () => Math.min(reviewUsd, budget - spent), timeoutMs: reviewMs };
	const reviewer = eyeReviewerFrom(options, place.env, place.cwd, limits);
	return {
		...reviewer,
		review: async (pair) => {
			if (spent >= budget) throw new Error(`the review budget of USD ${budget} is used up`);
			const reply = await reviewer.review(pair);
			spent += reply.costUsd ?? 0;
			return reply;
		}
	};
}

function chosenReviewer(options: EyeRejudgeOptions, place: RejudgePlace): EyeReviewer {
	try {
		return budgetedReviewer(options, place);
	} catch (error) {
		if (error instanceof RangeError) throw new ExpectedCliError(`Eye reviewer: ${error.message}.`);
		throw error;
	}
}

/**
 * `harness build eye-review`: re-judge stored tier-1 fails by eye review only. Each folder is
 * an evidence bundle (`design.png`, `built.png`, `verdict.json`, optionally `failure.json`);
 * nothing is rebuilt and no browser is started. Writes `results.json` and the flip sheet
 * `flips.html`, and gives the table with its totals to print. The reviewer judges the two
 * pictures blind unless `rows` is asked. Answers are kept by pictures, rows, instruction and
 * model, so a second run pays for nothing it already asked.
 */
export async function runEyeRejudge(
	folders: string[],
	options: EyeRejudgeOptions,
	place: RejudgePlace = { env: process.env, cwd: process.cwd() }
): Promise<string> {
	if (!folders.length)
		throw new ExpectedCliError('Give at least one evidence bundle folder to re-judge.');
	const reviewer = chosenReviewer(options, place);
	const out = resolve(place.cwd, options.out ?? '.cache/harness/eye-review/rejudge');
	const cache = resolve(place.cwd, options.cache ?? '.cache/harness/eye-review/cache');
	const bundles = folders.map((folder) => resolve(place.cwd, folder));
	const rows = await rejudgeBundles(bundles, { reviewer: () => reviewer, cache });
	const totals = rejudgeTotals(rows);
	const { model, effort, mock } = reviewer;
	const by = { model, effort, ...(mock ? { mock } : {}) };
	const results: RejudgeResults = { reviewer: by, totals, rows };
	const [file, sheet] = [join(out, 'results.json'), join(out, 'flips.html')];
	await mkdir(out, { recursive: true });
	await writeFile(file, JSON.stringify(results, null, '\t') + '\n');
	await writeFile(sheet, await flipSheet(rows));
	const said = [rejudgeTotalsLine(totals), rejudgeReviewerLine(reviewer, totals)];
	return [rejudgeTable(rows), '', ...said, `Results: ${file}`, `Flip sheet: ${sheet}`].join('\n');
}

/** Register the re-judge beside the build's other actions. */
export function registerEyeReview(build: Command) {
	build
		.command('eye-review <bundles...>')
		.description('Re-judge stored failed parts by eye review only: no rebuild, no browser.')
		.option('--out <folder>', 'Where results.json and flips.html are written.')
		.option('--cache <folder>', 'Where answers are kept, so no bundle is paid for twice.')
		.option('--model <id>', 'Reviewer as model[:effort] (default claude-sonnet-5-5:high).')
		.option('--disputed [model]', 'Review with a stronger model: opus (default) or fable.')
		.option('--rows', 'Show the reviewer the failed tier-1 rows; by default it judges blind.')
		.option('--budget-usd <amount>', 'Most to spend on reviews in this run (default 1).')
		.option('--mock [verdict]', 'Use the fake reviewer (real or too-strict): no model call.')
		.action(async (bundles: string[], options: EyeRejudgeOptions) =>
			console.log(await runEyeRejudge(bundles, options))
		);
}
