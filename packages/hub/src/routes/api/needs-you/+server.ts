// @harness-generated operation-api-v1
import { handleReadOpenAsks } from './handleReadOpenAsks';
import type { RequestHandler } from './$types';
export const GET: RequestHandler = ({ request, platform }) =>
	handleReadOpenAsks(request, platform?.env);
