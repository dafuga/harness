import { handleReadOverviewStatus } from './handleOverviewStatus';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = ({ request, platform }) =>
	handleReadOverviewStatus(request, platform?.env);
