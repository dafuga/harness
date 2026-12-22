import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { checkGit } from '../../../../../scripts/shared-checks/checkGit';
import type { MeasureName, Measured, PageBuildRun } from './recordPageBuild.types';

const known = (value: number): Measured => ({ value: Math.round(value * 1000) / 1000 });
const unknown = (reason: string): Measured => ({ value: null, reason });

const needed = (run: PageBuildRun) => run.plan.filter((part) => part.action !== 'reuse');
const filesOf = (run: PageBuildRun) => run.plan.flatMap((part) => part.file ?? []);
/** A part in a shared folder is not written for one page only. */
const isShared = (file: string) => /(^|\/)shared[^/]*\//.test(file);

/** Commits on the page's files that the command did not make. */
export function handEdits(root: string, run: PageBuildRun) {
	const files = filesOf(run);
	if (!files.length) return undefined;
	const log = checkGit(root, ['log', '--format=%H', run.startCommit + '..HEAD', '--', ...files]);
	const own = new Set(run.commandCommits);
	return log.split('\n').filter((sha) => sha && !own.has(sha));
}

function commandShare(run: PageBuildRun) {
	const work = needed(run);
	if (!work.length) return unknown('no part needed work');
	const changed = new Set(run.changedParts);
	return known(work.filter((part) => changed.has(part.name)).length / work.length);
}

/** Lines reused from shared parts against those and the lines written for this page only. */
function reusedShare(root: string, run: PageBuildRun) {
	if (!run.bestCommit) return unknown('no round was kept');
	const own = filesOf(run).filter((file) => !isShared(file));
	const range = [run.startCommit, run.bestCommit];
	const stat = own.length ? checkGit(root, ['diff', '--numstat', ...range, '--', ...own]) : '';
	const lines = stat.split('\n').map((line) => Number(line.split('\t')[0]) || 0);
	const written = lines.reduce((sum, count) => sum + count, 0);
	const reused = run.plan
		.filter((part) => part.action === 'reuse' || (part.file && isShared(part.file)))
		.flatMap((part) => (part.file && existsSync(join(root, part.file)) ? [part.file] : []))
		.reduce((sum, file) => sum + readFileSync(join(root, file), 'utf8').split('\n').length, 0);
	return written + reused ? known(reused / (written + reused)) : unknown('no lines to count');
}

/** Each call covers several parts, so a part's model time is the calls shared over the parts. */
function modelSeconds(run: PageBuildRun) {
	if (!run.modelCalls) return unknown('the run did not pass its model calls on');
	const parts = new Set(run.modelCalls.flatMap((call) => call.parts));
	if (!parts.size) return unknown('no model call was made');
	return known(run.modelCalls.reduce((sum, call) => sum + call.seconds, 0) / parts.size);
}

export function measurePageBuild(root: string, run: PageBuildRun): Record<MeasureName, Measured> {
	const parts = run.plan.length;
	const perPart = (value: number) => (parts ? known(value / parts) : unknown('the plan is empty'));
	const edits = handEdits(root, run);
	return {
		commandShare: commandShare(run),
		handEditsPerPart: edits ? perPart(edits.length) : unknown('the plan names no files'),
		reusedShare: reusedShare(root, run),
		modelSecondsPerPart: modelSeconds(run),
		totalSecondsPerPart: perPart(run.elapsedMs / 1000),
		faultsPerPart: perPart(run.faults.length)
	};
}
