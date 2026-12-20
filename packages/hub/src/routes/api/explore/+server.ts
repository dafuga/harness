import { serveExplorePartsRoute } from '../../../lib/factories/serveExploreApi';

/** Thin bare-bones SvelteKit route delegating Explore live project parts to ExplorerFactory. */
export const GET = serveExplorePartsRoute;
