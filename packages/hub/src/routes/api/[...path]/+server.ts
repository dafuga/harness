// @harness-uid u_27vk6z5cua
import { createFactoryRouteHandler } from '../../../lib/factories/hubApiFactoryDispatch';

const handler = createFactoryRouteHandler('GatewayServerFactory');

export const GET = handler;
export const POST = handler;
export const DELETE = handler;
export const PUT = handler;
export const PATCH = handler;
