// @harness-uid u_kgyfgod62o
import { createFactoryRouteHandler } from '../../../../lib/factories/hubApiFactoryDispatch';

const handler = createFactoryRouteHandler('TasksServerFactory', 'deliveries');

export const GET = handler;
export const HEAD = handler;
