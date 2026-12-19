// @harness-uid u_3gjukogf6c
import { createFactoryRouteHandler } from '../../../lib/factories/hubApiFactoryDispatch';

const handler = createFactoryRouteHandler('PersonalApiFactory');

export const GET = handler;
export const POST = handler;
