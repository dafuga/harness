// @harness-uid u_hubmac2222
import { createFactoryRouteHandler } from '../../../lib/factories/hubApiFactoryDispatch';

/** Preserve requested path so trailing-slash aliases are refused with a 404 instead of 308. */
export const trailingSlash = 'ignore';

export const GET = createFactoryRouteHandler('DownloadsFactory', 'download-get');
export const HEAD = createFactoryRouteHandler('DownloadsFactory', 'download-head');
