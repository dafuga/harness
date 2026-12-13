import type { Snippet } from 'svelte';
import type { HubPagesProps } from '$reports/built/HubPages.types';
import type { HubAssemblyDeps } from '$reports/built/runtime/hubAssemblyRuntime.types';

export type {
	HubAdapter,
	HubAssemblyDeps,
	HubAssemblyManifest,
	HubStepRegistry
} from '$reports/built/runtime/hubAssemblyRuntime.types';
export type { HubPagesProps };

/**
 * Inputs for signed-in HubPages activation. `actorId` is the signed-in
 * account id from the existing session, or null when signed out or still
 * loading; activation never runs without it. `deps` is null until the real
 * step registry has loaded. `children` is the original route experience,
 * rendered unchanged whenever activation does not produce a complete bag.
 * `liveTick` changes when the layout's live records land (home read granted,
 * snapshot present) so a resolution that failed closed before they arrived
 * retries once with the actual records; it carries no data of its own.
 */
export interface HubPagesActivationProps {
	children: Snippet;
	pathname: string;
	actorId: string | null;
	deps: HubAssemblyDeps | null;
	liveTick?: number;
}

/** The strict-resolver bundle the layout builds once: manifest, generated real steps, live adapter. */
export interface HubPagesActivationDeps extends HubAssemblyDeps {}
