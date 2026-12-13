import type { HubRequestInput } from '../../models/development-tooling/DesktopBridge.types';
import type { HubPageId, HubPagesProps } from '$reports/built/HubPages.types';
import type {
	HubAdapter,
	HubAssemblyManifest
} from '$reports/built/runtime/hubAssemblyRuntime.types';

export type { HubPageId, HubPagesProps };

export type HubRequestFn = (input: HubRequestInput) => Promise<unknown>;

export interface MacHubAssembly {
	props: HubPagesProps;
	failures: readonly { code: string }[];
}

export type { HubAdapter, HubAssemblyManifest };
