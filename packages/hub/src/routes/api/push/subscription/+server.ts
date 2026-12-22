// @harness-uid u_ilmf6jcere
import { createFactoryRouteHandler } from '../../../../lib/factories/hubApiFactoryDispatch';

const handler = createFactoryRouteHandler('NotificationsServerFactory');

export const POST = handler;
export const DELETE = handler;
