import { serveExplorePartsHistory } from '../../../../../lib/factories/serveExploreApi';

/** Thin bare-bones SvelteKit route delegating part commit history to ExplorerFactory. */
export const GET = serveExplorePartsHistory;
