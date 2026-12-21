import { serveExplorePartsCommit } from '../../../../../lib/factories/serveExploreApi';

/** Thin bare-bones SvelteKit route delegating commit diffs and measures to ExplorerFactory. */
export const GET = serveExplorePartsCommit;
