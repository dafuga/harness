export type E2eBrowser = 'chromium' | 'webkit' | 'firefox';

export type E2eRuntime = 'container' | 'macos-vm' | 'macos-host';

export type E2eProfileName = 'good-lte' | 'bad-lte' | '3g' | 'flaky' | 'offline' | 'dead-zone';

export type E2eBudgetMode = 'warn' | 'fail';

export type E2eTargetName = 'local' | 'dev' | 'staging';

export interface E2eResourcesConfig {
	cpus: number;
	memoryMiB: number;
	shmMiB: number;
	timeoutMs: number;
}

export interface E2eTargetsConfig {
	allowed: Partial<Record<E2eTargetName, string>>;
}

export interface E2eSetupConfig {
	install?: string[];
	build?: string[];
}

export interface E2eServerConfig {
	command: string[];
	readyUrl: string;
	readyTimeoutMs: number;
	env?: Record<string, string>;
}

export interface E2eGateConfig {
	defaultProfile: E2eProfileName;
	defaultSeed: number;
	faultOrigin: boolean;
}

export interface E2eBudgetsConfig {
	file: string;
	prMode: E2eBudgetMode;
	releaseMode: E2eBudgetMode;
}

export interface E2eSuiteConfig {
	runtime: E2eRuntime;
	fallbackRuntime?: 'macos-host';
	command: string[];
	profile?: E2eProfileName;
	browsers?: E2eBrowser[];
	target?: E2eTargetName;
	budgetGate?: boolean;
	timeoutMs?: number;
}

export interface E2eCredentialsConfig {
	envFromVault: string[];
}

export interface E2eConfig {
	$schema?: string;
	version: 1;
	image: string;
	macosImage?: string;
	browsers: E2eBrowser[];
	resources: E2eResourcesConfig;
	targets: E2eTargetsConfig;
	setup?: E2eSetupConfig;
	server?: E2eServerConfig;
	gate: E2eGateConfig;
	budgets?: E2eBudgetsConfig;
	suites: Record<string, E2eSuiteConfig>;
	credentials?: E2eCredentialsConfig;
}

export type E2eConfigInput = Record<string, unknown> | null | undefined;

export interface E2eConfigValidationIssue {
	path: string;
	message: string;
}

export type E2eConfigValidationResult =
	| { ok: true; config: E2eConfig }
	| { ok: false; issues: E2eConfigValidationIssue[] };

export interface E2eAllowedOrigin {
	protocol: 'http:' | 'https:';
	hostname: string;
	port: number;
}
