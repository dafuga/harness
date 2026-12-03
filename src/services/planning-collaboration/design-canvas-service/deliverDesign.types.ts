// @harness-uid u_fbbkk6bv5s
import type { trackerStage } from '../../../utils/projects-sessions/trackerPlanning';

export type DesignDeliverStage = ReturnType<typeof trackerStage>;

export interface DesignFlagPayload {
	question: string;
	options: string[];
	recommend?: number;
	summary?: string;
}

export interface DeliverDesignOptions {
	root: string;
	canvas: string;
	item: string;
	stage: DesignDeliverStage;
	message?: string;
	prTitle?: string;
	flagFile?: string;
	viewer?: string;
	render?: boolean;
	land?: boolean;
	dryRun?: boolean;
}

export type DeliverCommandRunner = (
	command: string,
	args: string[],
	cwd: string
) => { status: number; stdout: string; stderr: string };

export interface DeliverDesignDeps {
	run?: DeliverCommandRunner;
	renderCanvas?: (canvas: string) => Promise<string[]>;
	attach?: (canvas: string, options: DeliverDesignOptions) => { url?: string };
}

export interface DeliverDesignResult {
	canvas: string;
	item: string;
	prUrl?: string;
	canvasUrl?: string;
	commands: string[];
	dryRun: boolean;
}

export interface ExecContext {
	run: DeliverCommandRunner;
	cwd: string;
	log: string[];
}
