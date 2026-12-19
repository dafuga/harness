// @harness-uid u_h2dfcusvfl
// @harness-uid u_3b7k2m9qxe
import { createFactoryRouteHandler } from '../../../../lib/factories/hubApiFactoryDispatch';
import { agentsRoute } from '../../../../lib/factories/AgentsServerFactory';

const handler = agentsRoute(createFactoryRouteHandler('AgentsFactory'));

export const POST = handler;
export const DELETE = handler;
