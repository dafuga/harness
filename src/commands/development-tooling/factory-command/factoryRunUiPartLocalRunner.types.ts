import type { UiPartTransportRunner } from './factoryRunUiPartTransport.types';

export type UiPartCommandOptions = {
	cwd: string;
	timeoutMs: number;
	maxBuffer: number;
	input?: Buffer;
	env: Record<string, string | undefined>;
};

export type UiPartCommand = (
	command: string,
	args: string[],
	options: UiPartCommandOptions
) => Promise<{ code: number; stdout: Buffer; stderr: string }>;

/** Trusted in-process wiring only. Request JSON never supplies these values. */
export type BoundUiPartTesterDeps = {
	direct?: (
		root: string,
		request: Record<string, unknown>,
		outDir?: string
	) => Promise<Record<string, unknown>>;
	isTesterHost?: () => boolean;
	runner?: UiPartTransportRunner;
	remoteRepoDir?: string;
	commandCommit?: string;
	env?: Record<string, string | undefined>;
};

export type ReturnedShot = {
	path: string;
	width: number;
	height: number;
	sha256: string;
	[key: string]: unknown;
};
