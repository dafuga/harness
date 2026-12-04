// @harness-uid u_kw7hf3onif
import type { BuildJudge, BuildPart, PublishedPlan, TaskBuildPorts } from './buildTask.types';
import type { LiveReceipt } from './liveReceipt.types';
import type { PartReport } from './part-tester/partTester.types';

/** What `harness build adopt` is asked: the failed part, and optionally which candidate and reviewer. */
export interface AdoptRequest {
	/** The part's plan name. */
	part: string;
	/** The kept checkpoint, or its start: refused unless it is the one the receipt keeps. */
	checkpoint?: string;
	/** The eye reviewer of the check, as `--eye-model` takes it; the build's own, else the default. */
	eyeModel?: string;
}

/** What an adoption does to the build's tree: Git and the one check, never a worker. */
export interface AdoptEffects {
	/** Whether this repository holds the commit. */
	has(commit: string): Promise<boolean>;
	/** Those of the files that differ from HEAD in the working tree, or are untracked. */
	changed(files: string[]): Promise<string[]>;
	/** The companion files beside `target` that the commit changed: what the part's check ran with. */
	companions(commit: string, target: string): Promise<string[]>;
	/** Write the files in the working tree as `source` has them; one it lacks is removed. */
	restore(source: string, files: string[]): Promise<void>;
	/** Run the part's declared check in the tree; true when it exits 0. */
	check(argv: string[], timeoutMs: number): Promise<boolean>;
	/** The report the shared tester left on the part; undefined when it left none. */
	report(judge: BuildJudge, part: BuildPart): Promise<PartReport | undefined>;
}

/** One adoption: the build's receipt and plan, the build's own ports and the tree's effects. */
export interface AdoptRun {
	receipt: LiveReceipt;
	plan: PublishedPlan;
	ports: TaskBuildPorts;
	effects: AdoptEffects;
	save(receipt: LiveReceipt): Promise<void>;
	/** Where an edit's change check leaves its report in this tree. */
	changeOut?: string;
}

/** What an adoption did, as the command prints it. */
export interface AdoptResult {
	item: string;
	part: string;
	checkpoint: string;
	result: 'pass' | 'fail';
	detail: string;
	/** What the eye review cost; a coder is never paid. */
	costUsd: number;
	/** The build-branch commit that carries the adopted files. */
	landed?: string;
	next: string;
}
