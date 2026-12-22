import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { unitJobs } from '../../../../../scripts/shared-checks/checkUnitJobs';
import { ExpectedCliError } from '../../../../core/errors';
import { toPascalCase } from '../../../../core/case';
import { designPath } from '../../../../../packages/hub/src/lib/explorer/readPartContractAndMedia';
import type { BuildOptions } from '../../build-command/buildStages.types';
import { timingDirectory } from '../../../../utils/development-tooling/buildTiming';
import { timedRun } from '../LandFactory/runTimes';
import {
	checkPagePlan,
	isPrototypePage,
	plannedParts,
	savePagePlan
} from '../UIPlanFactory/pagePlan';
import { partWaves } from './partWaves';
import { runInputs } from '../registerFactoryRun';
import { runUiCommand } from '../uiCommandFactory';
import { refinePage } from './refineRun';

const pagesSchema = z.object({
	pages: z.record(
		z.string(),
		z.object({ name: z.string(), own: z.looseObject({ c: z.array(z.string()).default([]) }) })
	)
});
const unfinished = new Set(['stopped', 'failed', 'refused', 'blocked', 'retry']);

/** @pure 1 when the run could not finish, 2 when it finished but a person has to look. */
export function exitCodeOf(result: object) {
	const status = 'status' in result ? String(result.status) : '';
	if (unfinished.has(status)) return 1;
	return status === 'review' ? 2 : 0;
}

const itemSchema = z.string().regex(/^[\w-][\w.-]*$/);
// Any of these asks for another build than "bring this page closer to its prototype".
const otherBuild = ['mock', 'inputs', 'from', 'manifest', 'flow', 'fixture', 'plan', 'design'];

/** A page the unit engine already captures, with its own components; a page plan names them. */
function existingParts(root: string, page: string) {
	const captured = new Set(unitJobs(root).flatMap((job) => job.shot?.part ?? []));
	if (!captured.has(page)) return [];
	const planned = isPrototypePage(root, page) ? plannedParts(root, page) : [];
	if (planned.length) return planned.filter((part) => captured.has(part));
	const { pages } = pagesSchema.parse(JSON.parse(readFileSync(join(root, designPath), 'utf8')));
	const entry = Object.values(pages).find((row) => toPascalCase(row.name) + 'Page' === page);
	return [page, ...(entry?.own.c ?? []).filter((part) => captured.has(part))];
}

/** True when `harness build page` should refine what is there instead of building it anew. */
export function refinesExistingPage(root: string, page: string, options: BuildOptions) {
	if (options.mode === 'refine') return true;
	if (otherBuild.some((key) => options[key as keyof BuildOptions])) return false;
	return existingParts(root, page).length > 0;
}

/** Work on the item's own branch, from a checkout without other changes. */
function useBuildBranch(root: string, branch: string) {
	const git = (...args: string[]) =>
		execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: 'pipe' }).trim();
	if (git('status', '--porcelain', '--untracked-files=no'))
		throw new ExpectedCliError('Commit your changes first: a refine round makes its own commits.');
	if (git('branch', '--show-current') !== branch) {
		if (git('for-each-ref', 'refs/heads/' + branch))
			throw new ExpectedCliError(`Branch ${branch} exists already. Switch to it to go on with it.`);
		git('switch', '-q', '-c', branch);
	}
	return git('rev-parse', 'HEAD');
}

const limitSchema = z.coerce.number<unknown>().positive().optional();

function limit(name: string, value: unknown) {
	const parsed = limitSchema.safeParse(value);
	if (!parsed.success) throw new ExpectedCliError(`${name} must be a number above 0.`);
	return parsed.data;
}

/** `harness build page <Page>` on a page that exists: measure, refine, land or hand to review. */
export async function buildExistingPage(
	root: string,
	page: string,
	options: BuildOptions,
	run: typeof refinePage = refinePage
) {
	const supplied = runInputs(options);
	const item = itemSchema.safeParse(options.item ?? supplied.item);
	if (!item.success) throw new ExpectedCliError('Name the tracker item with --item.');
	const parts = options.parts ?? existingParts(root, page);
	if (!parts.length) throw new ExpectedCliError(`No pictures of ${page} to compare with.`);
	const limits = {
		maxRounds: limit('--design-match-max-rounds', options.designMatchMaxRounds),
		maxUsd: limit('--budget-usd', options.budgetUsd),
		maxMinutes: limit('minutes', supplied.minutes)
	};
	const baseBranch = z.string().optional().parse(supplied.base);
	const commit = useBuildBranch(root, 'build/' + item.data);
	const place = { worktree: root, commit, baseBranch };
	const waves = partWaves(root, page, parts);
	const result = await run({ page, parts, waves, item: item.data, ...place, ...limits });
	return { ...result, page, parts, item: item.data };
}

/** Build a new page or bring an existing one closer; its timing line is written when it ends. */
function buildPage(name: string, options: BuildOptions) {
	const root = process.cwd();
	const { item, mock, out } = options;
	if (!mock && isPrototypePage(root, name)) checkPagePlan(root, name);
	const refine = refinesExistingPage(root, name, options);
	const run = async (): Promise<object> => {
		const result: object = refine
			? await buildExistingPage(root, name, options)
			: await runUiCommand('page', name, options);
		const code = exitCodeOf(result);
		if (code) process.exitCode = code;
		return result;
	};
	const what = { kind: refine ? 'refine' : 'page', what: name, item, mock };
	return timedRun(what, run, timingDirectory(out));
}

/** Pages of the final prototype are planned from its list, and built only from a current plan. */
export function runPage(mode: 'design' | 'plan' | 'build', name: string, options: BuildOptions) {
	if (options.dryRun) return undefined;
	if (mode === 'build') return buildPage(name, options);
	const root = process.cwd();
	const listed = mode === 'plan' && !options.mock && isPrototypePage(root, name);
	return listed ? savePagePlan(root, name) : undefined;
}
