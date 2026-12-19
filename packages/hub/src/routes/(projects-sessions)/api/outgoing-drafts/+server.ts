// @harness-uid u_n6dmwj3gpk
import { createFactoryRouteHandler } from '../../../../lib/factories/hubApiFactoryDispatch';

const handler = createFactoryRouteHandler('MessagesServerFactory');

export const GET = handler;
export const POST = handler;
