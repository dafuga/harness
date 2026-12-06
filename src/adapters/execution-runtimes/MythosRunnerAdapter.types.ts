// @harness-uid u_mtn3z43pb2
// @harness-uid u_p2h8l0r6h7
import type { Duplex } from 'node:stream';
import type { ContainerBrowserHost } from './ContainerBrowserAdapter.types';
import type { MythosNordVpnCredentials } from './MythosSecretStoreAdapter.types';

export interface MythosRunnerAdapterConfig {
	name?: string;
	colimaProfile?: string;
	proxyPort?: number;
	host?: ContainerBrowserHost;
	executeColima?: (args: string[]) => Promise<void>;
	fetchHostCountry?: () => Promise<string>;
}

export interface MythosRunnerStatus {
	colimaProfile: string;
	vpnRunning: boolean;
	runnerRunning: boolean;
	vpnImage?: string;
	runnerImage?: string;
	containerCountry?: string;
	hostCountry?: string;
	proxyUrl: string;
}

export interface MythosClaudeRunInput {
	apiKey: string;
	model: string;
	args: string[];
	cwd?: string;
}

export interface MythosRunnerHost extends ContainerBrowserHost {
	execInteractive(
		container: string,
		command: string[],
		stdinLine: string
	): Promise<{ exitCode: number }>;
	copyTarToContainer(container: string, destination: string, tarBytes: Buffer): Promise<void>;
}

export interface MythosSetupOptions {
	imageDir: string;
	nordVpn: MythosNordVpnCredentials;
	downloadKbps?: number;
	diskImage?: string;
}

export type MythosPipeStream = Duplex;
