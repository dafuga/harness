import type { RequestHandler } from './$types';
import {
	DELETE as legacyDelete,
	PATCH as legacyPatch,
	POST as legacyPost,
	PUT as legacyPut
} from '../[...path]/+server';
import { handleListProjects } from './handleListProjects';

export const GET: RequestHandler = ({ request, platform }) =>
	handleListProjects(request, platform?.env);

export const POST: RequestHandler = (event) => legacyPost(event as Parameters<typeof legacyPost>[0]);
export const DELETE: RequestHandler = (event) =>
	legacyDelete(event as Parameters<typeof legacyDelete>[0]);
export const PUT: RequestHandler = (event) => legacyPut(event as Parameters<typeof legacyPut>[0]);
export const PATCH: RequestHandler = (event) =>
	legacyPatch(event as Parameters<typeof legacyPatch>[0]);
