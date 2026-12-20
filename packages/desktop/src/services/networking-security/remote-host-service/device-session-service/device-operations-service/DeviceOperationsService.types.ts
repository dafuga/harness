// @harness-uid u_c37vr4cyvl
import type { ClientProjectsService } from '../ClientProjectsService';
import type { ProviderDiscoveryService } from '../../../../agents-providers/provider-discovery-service/ProviderDiscoveryService';
import type { RepositoryArbiterService } from '../../../../projects-sessions/RepositoryArbiterService';
import type { RemoteGrant } from '../../../../../../../remote/src/index';
import type { homeReadMethods } from '../../../../../../../remote/src/models/networking-security/RemoteValues';

export interface DeviceOperationsOptions {
	projects: ClientProjectsService;
	providers: ProviderDiscoveryService;
	arbiter: RepositoryArbiterService;
	/** The current grant of the device. Read again for every request. */
	grant: () => RemoteGrant;
	home?: () => Promise<unknown>;
	homeChat?: (input: Fields) => Promise<unknown>;
	personalTasks?: (input: Fields) => Promise<unknown>;
	homeDocument?: (input: Fields) => Promise<unknown>;
	/** The single Home operations this computer answers, by wire method. */
	homeReads?: HomeReads;
	trackerPull?: (input: Fields) => Promise<unknown>;
	trackerPush?: (input: Fields) => Promise<unknown>;
}

export type Fields = Record<string, unknown>;

export type HomeReads = Partial<
	Record<(typeof homeReadMethods)[number], (input: Fields) => Promise<unknown>>
>;

export type Operation = (input: unknown) => Promise<unknown>;
