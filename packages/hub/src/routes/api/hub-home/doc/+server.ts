// @harness-uid u_og6ec5gl47
// @harness-uid u_h0medocr01
import { createFactoryRouteHandler } from '../../../../lib/factories/hubApiFactoryDispatch';

const handler = createFactoryRouteHandler('HomeServerFactory');

export const GET = handler;
export const POST = handler;
export const PUT = handler;
