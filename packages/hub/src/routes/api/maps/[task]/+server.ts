import { createFactoryRouteHandler } from '$lib/factories/WayfinderMapServer';

export const GET = createFactoryRouteHandler('PlansServerFactory', 'read');
