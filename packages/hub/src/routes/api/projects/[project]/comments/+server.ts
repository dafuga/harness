import { createFactoryRouteHandler } from '../../../../../lib/factories/hubApiFactoryDispatch';

export const GET = createFactoryRouteHandler('CommentsServerFactory', 'comments-list');
export const POST = createFactoryRouteHandler('CommentsServerFactory', 'comments-create');
