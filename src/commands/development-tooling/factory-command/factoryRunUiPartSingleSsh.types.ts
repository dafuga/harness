export type SingleSshRunner = (
	argv: string[],
	stdin: Buffer
) => Promise<{ exitCode: number; stdout: Buffer; stderr: string }>;

export type SingleSshSpec = {
	stage: string;
	planRef: string;
	inTarPath: string;
	inTarBytes: number;
	inTarSha256: string;
	argv: string[];
	remoteScript: string;
	pushArgv: string[];
};
