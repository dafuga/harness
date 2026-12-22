import { serveExplorePartsCommit } from '../../../../../lib/factories/PartsServerFactory.explore';

/** Thin bare-bones SvelteKit route delegating commit diffs and measures to ExplorerFactory. */
export const GET = serveExplorePartsCommit;
