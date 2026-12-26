// @harness-uid u_bl6xl2h4a3

export type WorkflowPushAuthState = 'authorized' | 'denied' | 'unknown';

export type WorkflowPushAuthSource =
	| 'trusted-metadata'
	| 'oauth-scope'
	| 'github-app'
	| 'unverified';

export interface TrustedWorkflowPushRule {
	readonly identity: string;
	readonly state: WorkflowPushAuthState;
	readonly detail?: string;
}

export type TrustedWorkflowPushMap = Readonly<Record<string, TrustedWorkflowPushRule>>;

export interface WorkflowPushAuthEntry {
	/** Normalized GitHub repository (`owner/repo`, lowercase). */
	readonly repo: string;
	/** Push identity observed on this runner (e.g. `dafuga`, `harness-dcnuc3[bot]`, or `unknown`). */
	readonly identity: string;
	readonly state: WorkflowPushAuthState;
	readonly source: WorkflowPushAuthSource;
	readonly detail?: string;
}

export interface WorkflowPushProbeResult {
	/** Authorization verdict keyed by normalized `owner/repo` (lowercase). */
	readonly repositories: Readonly<Record<string, WorkflowPushAuthEntry>>;
	/** Map from lowercase project name to normalized `owner/repo`. */
	readonly projectRepos: Readonly<Record<string, string>>;
}

export interface WorkflowPushExecInput {
	readonly executable: string;
	readonly args: readonly string[];
	readonly env: Readonly<Record<string, string | undefined>>;
	readonly timeoutMs: number;
}

export type WorkflowPushExec = (input: WorkflowPushExecInput) => Promise<string>;

export interface WorkflowPushProbeOptions {
	readonly exec?: WorkflowPushExec;
	readonly gitExecutable?: string;
	readonly ghExecutable?: string;
	readonly ghConfigDir?: string;
	readonly env?: Readonly<Record<string, string | undefined>>;
	readonly timeoutMs?: number;
	readonly trustedMetadata?: TrustedWorkflowPushMap;
}

export interface CachedWorkflowPushProbe {
	read(): WorkflowPushProbeResult;
	refresh(): Promise<void>;
}

export interface WorkflowEditPushGuardInput {
	readonly cwd: string;
	readonly base?: string;
	readonly head?: string;
	readonly files?: readonly string[];
	readonly trustedMetadata?: TrustedWorkflowPushMap;
	readonly probeOptions?: WorkflowPushProbeOptions;
	readonly probe?: (cwd: string) => Promise<WorkflowPushAuthEntry | undefined>;
}

export type WorkflowEditPushGuardResult =
	| {
			readonly allowed: true;
			readonly files: readonly string[];
			readonly entry?: WorkflowPushAuthEntry;
	  }
	| {
			readonly allowed: false;
			readonly files: readonly string[];
			readonly entry: WorkflowPushAuthEntry;
			readonly reason: string;
	  };
