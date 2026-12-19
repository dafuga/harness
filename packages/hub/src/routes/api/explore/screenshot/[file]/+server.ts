import { serveExploreScreenshot } from '../../../../../lib/factories/serveExploreApi';

/** Thin bare-bones SvelteKit route delegating Explore screenshots to ExplorerFactory. */
export const GET = serveExploreScreenshot;
