// @harness-uid u_kw7hf3onif
import type { BoundedCommandResult } from '../../../../adapters/execution-runtimes/BoundedCommandAdapter.types';
import type { BuildJudge } from '../buildTask.types';

/** The environment a run is placed by. */
export type JudgeEnv = Record<string, string | undefined>;

/** The flags of one part check, as the tester parsed them. */
export type PartFlags = Record<string, string | boolean | string[] | undefined>;

/** What the host answers: the judge it fixed and the files it committed, or why it refused. */
export interface FixAnswer {
	judge?: BuildJudge;
	files?: string[];
	refused?: string;
}

/** A judgement that names where it was captured. */
export interface JudgedOn {
	/** The computer that captured and judged the pictures, and the one that handed it there. */
	captured?: JudgeCapture;
}

/** How a computer off the judging host reaches it over SSH. */
export interface JudgeSsh {
	/** The SSH config file that names the host; `~` is the home folder. */
	config: string;
	/** The account the judging runs as there, when the connection lands as another one. */
	user?: string;
	/** A checkout of this repository on the host: its objects are not sent again. */
	checkout: string;
	/** The folder on the host that holds the repository and runs of handed-over judging. */
	folder: string;
}

/** `judging` in `harness.build.json`: the one computer every picture is judged on. */
export interface JudgeSettings {
	host: string;
	ssh?: JudgeSsh;
}

/** The way to the judging host: where git pushes a tree to it and how a script runs there. */
export interface JudgeLink {
	folder: string;
	checkout?: string;
	push: { repository: string; args: string[]; env: Record<string, string> };
	run(script: string, input: Buffer, timeoutMs: number): Promise<BoundedCommandResult>;
}

/** This computer is not the judging host: what it judges is handed there. */
export interface JudgeAway {
	host: string;
	from: string;
	link: JudgeLink;
}

/** The computer a judgement was captured on, and the one that handed it there. */
export interface JudgeCapture {
	computer: string;
	from?: string;
	mock?: true;
}

/** One command to run on the judging host, in a copy of this working tree. */
export interface JudgeJob {
	/** A local folder sent beside the tree; the command reads it as "$run/in". */
	inputs: string;
	/** Bash run in the copied tree; what it leaves in "$run/result" comes back. */
	command: string;
	/** Commits besides the working tree that the command reads. */
	commits?: string[];
	timeoutMs: number;
}

/** What came back: the local copy of "$run/result", and where the tree and it lay on the host. */
export interface JudgeResult {
	folder: string;
	remoteTree: string;
	remoteResult: string;
	remove(): Promise<void>;
}
