// @harness-uid u_kgyfgod62o
import { createFactoryRouteHandler } from '../../../../lib/factories/hubApiFactoryDispatch';

const handler = createFactoryRouteHandler('TrackerOverviewFactory', 'deliveries');

export const GET = handler;
export const HEAD = handler;
