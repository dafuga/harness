import { z } from 'zod';
import { PrototypesFactory } from './PrototypesFactory';
import type { Selection, Review } from './prototypeReview.types';

const preview = PrototypesFactory.scope.extend({
	part: PrototypesFactory.part,
	preview: z.string().regex(/^[a-f0-9]{64}$/),
	current: z.boolean(),
	canComment: z.boolean().optional(),
	consumers: z.array(z.string()),
	threads: z.array(
		z.object({
			id: z.uuid(),
			messages: z.array(
				z.object({
					id: z.string(),
					text: z.string(),
					authorName: z.string().nullish()
				})
			)
		})
	),
	design: z.object({
		version: z.string(),
		images: z.array(
			z.object({
				state: z.string(),
				viewport: z.string(),
				bytes: z.number(),
				sha256: z.string().regex(/^[a-f0-9]{64}$/)
			})
		)
	})
});
const receipt = z.object({
	requestId: z.uuid(),
	collaborationCommit: z.string().min(1),
	thread: z.object({ id: z.string().min(1), messages: z.array(z.object({ text: z.string() })) })
});

export async function readPrototype(
	selection: Selection,
	client: Pick<PrototypesFactory, 'preview' | 'submit'> = new PrototypesFactory()
): Promise<Review> {
	const { part, ...scope } = selection;
	const response = await client.preview(part, scope);
	if (!response.ok) throw Error('Prototype unavailable');
	const view = preview.parse(await response.json());
	if (
		view.design.version !== scope.version ||
		Object.entries(selection).some(([key, value]) => view[key as keyof Selection] !== value)
	)
		throw Error('Prototype changed');
	return {
		images: view.design.images,
		consumers: view.consumers,
		messages: view.threads.flatMap((thread) =>
			thread.messages.map((message) => ({ ...message, threadId: thread.id }))
		),
		image: async (image) => {
			const { commit, branch, version, projectId } = scope;
			const params = new URLSearchParams({
				commit,
				branch,
				version,
				entityId: part,
				sha256: image.sha256
			});
			return '/api/projects/' + encodeURIComponent(projectId) + '/image?' + params;
		},
		comment:
			view.current && view.canComment
				? async (text, requestId, threadId) => {
						const result = await client.submit(part, {
							...scope,
							action: 'comment',
							threadId,
							text,
							requestId,
							preview: view.preview
						});
						if (!result.ok) throw Error('Comment not confirmed');
						const saved = receipt.parse(await result.json());
						if (
							saved.requestId !== requestId ||
							(threadId && saved.thread.id !== threadId) ||
							!saved.thread.messages.some((m) => m.text === text.trim())
						)
							throw Error('Missing comment');
						return 'shared';
					}
				: undefined
	};
}
