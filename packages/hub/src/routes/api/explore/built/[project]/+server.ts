import { serveExplorePartsBuilt } from '../../../../../lib/factories/serveExploreApi';

/** Thin bare-bones SvelteKit route delegating built-yet status to ExplorerFactory. */
export const GET = serveExplorePartsBuilt;
