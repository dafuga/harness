// @harness-uid u_pjqhodwlw3
import type { Actor } from 'collaboration';
import { pinnedDesignSource } from '../../../../../../src/utils/projects-sessions/trackerDeliveryReview';
import { readPublishedHome } from './homeStore';
import type { HomeDeps } from './homePolicy.types';

/** The verified owner can read a pinned design listed by a currently published ask. */
export async function browseHomeDesign(url: URL, deps: HomeDeps, actor: Actor) {
	const id = url.searchParams.get('id');
	if (!id || !/^[a-f0-9]{64}$/.test(id) || url.searchParams.size !== 1)
		return { status: 400, body: { error: 'invalid-input' } };
	if (!deps.bucket || !deps.loadDesign) return { status: 503, body: { error: 'unavailable' } };

	const home = await readPublishedHome(deps.bucket, actor.id, deps.now);
	const attachment = home?.openAsks
		?.flatMap((ask) => ask.attachments ?? [])
		.find((entry) => entry.id === id && entry.kind === 'design');
	const source = pinnedDesignSource(attachment?.url);
	if (!source) return { status: 404, body: { error: 'not-found' } };
	const canvas = await deps.loadDesign(actor, source.repo, source.commit, source.name);
	return { status: 200, body: canvas };
}
