import { serveExplorePartsHistory } from '../../../../../lib/factories/PartsServerFactory.explore';

/** Thin bare-bones SvelteKit route delegating part commit history to ExplorerFactory. */
export const GET = serveExplorePartsHistory;
