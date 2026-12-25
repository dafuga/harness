import { serveExploreScreenshot } from '../../../../../lib/factories/PartsServerFactory.explore';

/** Thin bare-bones SvelteKit route delegating Explore screenshots to ExplorerFactory. */
export const GET = serveExploreScreenshot;
