import { z } from 'zod';
import { PrototypesFactory } from './PrototypesFactory';
import type { Selection, Review, ReviewTarget } from './prototypeReview.types';

const preview = PrototypesFactory.scope.extend({
	part: PrototypesFactory.part,
	preview: z.string().regex(/^[a-f0-9]{64}$/),
	current: z.boolean(),
	canComment: z.boolean().optional(),
	consumers: z.array(z.string()),
	threads: z.array(
		z.object({
			id: z.uuid(),
			target: PrototypesFactory.target.nullish(),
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
	thread: z.object({
		target: PrototypesFactory.target.nullish(),
		id: z.string().min(1),
		messages: z.array(z.object({ text: z.string() }))
	})
});

function checkTarget(images: Review['images'], input: ReviewTarget) {
	const target = PrototypesFactory.target.parse(input);
	if (
		!images.some(
			(image) =>
				image.sha256 === target.imageSha256 &&
				image.state === target.state &&
				image.viewport === target.viewport
		)
	)
		throw Error('Image changed');
	return target;
}

function confirm(
	saved: z.infer<typeof receipt>,
	{ requestId, text, threadId }: { requestId: string; text: string; threadId?: string },
	target?: ReviewTarget | null
) {
	if (
		saved.requestId !== requestId ||
		(threadId && saved.thread.id !== threadId) ||
		JSON.stringify(saved.thread.target ?? null) !== JSON.stringify(target ?? null) ||
		!saved.thread.messages.some((m) => m.text === text.trim())
	)
		throw Error('Missing comment');
}

function writer(
	client: Pick<PrototypesFactory, 'submit'>,
	view: z.infer<typeof preview>
): Review['comment'] {
	const { projectId, branch, commit, version, part } = view;
	return async (text, requestId, threadId, input) => {
		const thread = view.threads.find((row) => row.id === threadId);
		if (threadId !== undefined && (!thread || input)) throw Error('Discussion changed');
		const target = input && checkTarget(view.design.images, input);
		const result = await client.submit(part, {
			projectId,
			branch,
			commit,
			version,
			action: 'comment',
			threadId,
			text,
			requestId,
			preview: view.preview,
			...(target && { target })
		});
		if (!result.ok) throw Error('Comment not confirmed');
		confirm(
			receipt.parse(await result.json()),
			{ requestId, text, threadId },
			target ?? thread?.target
		);
		return 'shared';
	};
}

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
	for (const thread of view.threads) {
		if (thread.target) checkTarget(view.design.images, thread.target);
	}
	return {
		canTarget: view.current && view.canComment,
		images: view.design.images,
		consumers: view.consumers,
		messages: view.threads.flatMap((thread) =>
			thread.messages.map((message) => ({ ...message, target: thread.target, threadId: thread.id }))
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
		comment: view.current && view.canComment ? writer(client, view) : undefined
	};
}
