import { serveExplorePartsBuilt } from '../../../../../lib/factories/PartsServerFactory.explore';

/** Thin bare-bones SvelteKit route delegating built-yet status to ExplorerFactory. */
export const GET = serveExplorePartsBuilt;
