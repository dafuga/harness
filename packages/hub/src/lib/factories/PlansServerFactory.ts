import type { Actor } from 'collaboration';
import { browseHomeDesign } from '../../routes/api/hub-home/homeDesignPolicy';
import {
	browseHomeDocument,
	uploadHomeDocument
} from '../../routes/api/hub-home/homeDocumentPolicy';
import type { HomeDeps } from '../../routes/api/hub-home/homePolicy.types';

const SHA256_RE = /^[a-f0-9]{64}$/;

function hasSingleDigestId(url: URL): boolean {
	const ids = url.searchParams.getAll('id');
	return url.searchParams.size === 1 && ids.length === 1 && SHA256_RE.test(ids[0]);
}

/** Reads an owner-scoped plan document after checking its single SHA-256 revision id. */
export async function readPlanDocument(url: URL, deps: HomeDeps, actor: Actor) {
	if (!hasSingleDigestId(url)) return { status: 400, body: { error: 'invalid-input' } };
	return browseHomeDocument(url, deps, actor);
}

/** Stores a native-owner plan document only when the published snapshot requested it. */
export async function uploadPlanDocument(
	request: Request,
	url: URL,
	deps: HomeDeps,
	actor: string
) {
	if (request.method !== 'PUT') return { status: 405, body: { error: 'method-denied' } };
	if (url.search) return { status: 400, body: { error: 'invalid-input' } };
	return uploadHomeDocument(request, deps, actor);
}

/** Reads an owner-scoped pinned design canvas listed by a published ask. */
export async function readPlanDesign(url: URL, deps: HomeDeps, actor: Actor) {
	if (!hasSingleDigestId(url)) return { status: 400, body: { error: 'invalid-input' } };
	return browseHomeDesign(url, deps, actor);
}
