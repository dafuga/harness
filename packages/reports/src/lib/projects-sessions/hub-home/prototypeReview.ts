import { z } from 'zod';
import { PrototypesFactory } from './PrototypesFactory';
import type {
	Selection,
	ReviewTarget,
	Review,
	MergedProject,
	PrototypeRequest,
	PrototypeImportSummary
} from './prototypeReview.types';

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

export function importSelection(projectId: string, target: PrototypeImportSummary) {
	return {
		projectId,
		branch: '',
		commit: target.revision,
		version: target.revision.slice(0, 8),
		part: target.name
	};
}

function projectKey(name: string): string {
	return name
		.trim()
		.normalize('NFD')
		.replace(/\p{Diacritic}/gu, '')
		.toLowerCase();
}

export function mergeProjects(
	base: ReadonlyArray<{ id: string; name: string }>,
	imports: ReadonlyArray<PrototypeImportSummary>
): MergedProject[] {
	const merged: MergedProject[] = [];
	const byKey = new Map<string, MergedProject>();
	for (const row of base) {
		const key = projectKey(row.name);
		if (!key || byKey.has(key)) continue;
		const entry: MergedProject = { id: row.id, name: row.name, isBase: true };
		byKey.set(key, entry);
		merged.push(entry);
	}
	for (const imp of imports) {
		const key = projectKey(imp.name) || projectKey(imp.project);
		if (!key) continue;
		const existing = byKey.get(key);
		if (existing) {
			if (!existing.imported) existing.imported = imp;
			continue;
		}
		const entry: MergedProject = {
			id: 'import:' + imp.project,
			name: imp.name,
			isBase: false,
			imported: imp
		};
		byKey.set(key, entry);
		merged.push(entry);
	}
	return merged;
}

/** A superseded selection must never publish a late result. */
export function observeProjectRead<T>(
	request: Promise<T> | undefined,
	update: (value: T) => void,
	fail: () => void
) {
	let active = true;
	request?.then(
		(value) => {
			if (active) update(value);
		},
		() => {
			if (active) fail();
		}
	);
	return () => {
		active = false;
	};
}

export function publishedSelection(part: string, review: Review): Selection {
	return { projectId: 'Harness', branch: '', commit: '', version: review.images[0].state, part };
}

export function observeImports(
	factory: PrototypesFactory,
	enabled: boolean,
	request: PrototypeRequest | undefined,
	update: (rows: PrototypeImportSummary[]) => void
) {
	update([]);
	if (enabled) return observeProjectRead(factory.listImports(request), update, () => update([]));
}
