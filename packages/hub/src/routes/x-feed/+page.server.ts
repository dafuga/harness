// @harness-uid u_ecafzntay4
import { loadXFeedRoute, submitXFeedAction } from './xFeedRouteHandler';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ setHeaders }) => loadXFeedRoute(setHeaders);

export const actions: Actions = {
	default: ({ request }) => submitXFeedAction(request)
};
