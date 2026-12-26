// @harness-uid u_azvaimhkrl
import { createFactoryRouteHandler } from '../../../lib/factories/hubApiFactoryDispatch';

const handler = createFactoryRouteHandler('HomeServerFactory');

export const GET = handler;
export const PUT = handler;
export const POST = handler;
export const DELETE = handler;
