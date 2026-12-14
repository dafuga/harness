import { handleReadQuota } from './handleQuota';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = ({ request, platform }) =>
	handleReadQuota(request, platform?.env);
