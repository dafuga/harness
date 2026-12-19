// @harness-uid u_dnhwcupn7m
import { createFactoryRouteHandler } from '../../../../lib/factories/hubApiFactoryDispatch';

const handler = createFactoryRouteHandler('ChatServerFactory');

export const GET = handler;
export const POST = handler;
export const PUT = handler;
