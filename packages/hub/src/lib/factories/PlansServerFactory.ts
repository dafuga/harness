import { z } from 'zod';
import type { Actor } from 'collaboration';
import { pinnedDesignSource } from '../../../../../src/utils/projects-sessions/trackerDeliveryReview';
import { trackerAttachmentDocumentSchema } from '../../../../../src/utils/projects-sessions/trackerAttachmentDocumentBytes';
import { hubHash } from '../../utils/development-tooling/hubJson';
import { readHomeDocument } from '../../routes/api/hub-home/homeDocumentStore';
import { readPublishedHome } from '../../routes/api/hub-home/homeStore';
import type { HomeDeps } from '../../routes/api/hub-home/homePolicy.types';

export const documentId = z.string().regex(/^[0-9a-f]{64}$/);
const pinnedOrigin = z.object({
	repo: z.string().min(1),
	ref: z.string().regex(/^[a-f0-9]{40}$/),
	path: z.string().min(1)
});

/** Reads attachments for the owner authenticated by the Home route. */
export class PlansServerFactory {
	constructor(
		private readonly deps: HomeDeps,
		private readonly actor: Actor
	) {}

	async readDocument(url: URL) {
		const { deps, actor } = this;
		if (!deps.bucket) return { status: 503, body: { error: 'unavailable' } };
		const id = documentId.parse(url.searchParams.get('id'));
		const document =
			(await readHomeDocument(deps.bucket, actor.id, id)) ?? (await this.recoverDocument(id));
		return document
			? { status: 200, body: document }
			: { status: 404, body: { error: 'not-found' } };
	}

	private async recoverDocument(id: string) {
		const { deps, actor } = this;
		if (!deps.bucket || !deps.loadDocument) return null;
		const home = await readPublishedHome(deps.bucket, actor.id, deps.now);
		const listing = home?.openAsks
			?.flatMap((ask) => ask.attachments ?? [])
			.find((entry) => entry.id === id && entry.bytes > 0 && entry.kind !== 'design');
		const origin = pinnedOrigin.safeParse(listing);
		if (!origin.success) return null;

		const { repo, ref, path } = origin.data;
		const document = await deps.loadDocument(actor, repo, ref, path);
		const parsed = trackerAttachmentDocumentSchema.safeParse(document);
		if (!parsed.success || (await hubHash(JSON.stringify(parsed.data))) !== id) return null;
		return parsed.data;
	}

	async readDesign(url: URL) {
		const { deps, actor } = this;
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
}
