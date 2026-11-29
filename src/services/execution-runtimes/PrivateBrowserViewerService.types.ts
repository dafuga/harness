// @harness-uid u_la3sco43bv
import type { Duplex } from 'node:stream';
import type { ContainerViewerGateConfig } from './ContainerViewerGateService.types';
import type { PrivateBrowserGateService } from './PrivateBrowserGateService';

export interface PrivateBrowserViewerConfig {
	assets: string;
	gate: PrivateBrowserGateService;
	deviceId: string;
	/** The executor-selected approved device's cookie digest. */
	pairedDevice: string;
	remote: NonNullable<ContainerViewerGateConfig['remote']>;
	pipe(): Duplex;
}

export interface PrivateBrowserViewerConnection {
	stop(): Promise<void>;
}
