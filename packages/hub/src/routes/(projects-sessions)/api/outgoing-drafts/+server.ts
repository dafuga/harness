// @harness-uid u_n6dmwj3gpk
import { createFactoryRouteHandler } from '../../../../lib/factories/hubApiFactoryDispatch';

const handler = createFactoryRouteHandler('OutgoingDraftsFactory');

export const GET = handler;
export const POST = handler;
