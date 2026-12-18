// @harness-uid u_azvaimhkrl
import { createFactoryRouteHandler } from '../../../lib/factories/hubApiFactoryDispatch';

const handler = createFactoryRouteHandler('HomeFactory');

export const GET = handler;
export const PUT = handler;
