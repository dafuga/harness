import { serveExplorePartsRoute } from '../../../lib/factories/PartsServerFactory.explore';

/** Thin bare-bones SvelteKit route delegating Explore live project parts to ExplorerFactory. */
export const GET = serveExplorePartsRoute;
