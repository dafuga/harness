// @harness-uid u_z3kphxlps4
import { createFactoryRouteHandler } from '../../../lib/factories/hubApiFactoryDispatch';

const handler = createFactoryRouteHandler('SpeechServerFactory');

export const GET = handler;
export const POST = handler;
