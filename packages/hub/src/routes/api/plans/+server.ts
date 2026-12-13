// @harness-generated operation-api-v1
import { handleReadPlans } from './handleReadPlans';
import type { RequestHandler } from './$types';
export const GET: RequestHandler = ({ request, platform }) =>
	handleReadPlans(request, platform?.env);
