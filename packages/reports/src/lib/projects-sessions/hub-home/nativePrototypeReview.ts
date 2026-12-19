import type { DesktopBridge } from '../../../../../desktop/src/models/development-tooling/DesktopBridge.types';
import type { ReviewReader, Selection, Review } from './prototypeReview.types';

export function nativePrototypeReview(
	bridge: DesktopBridge,
	isCurrent: () => boolean,
	writable = true
): ReviewReader {
	return async (selection) => {
		const { part, projectId, commit, version } = selection;
		const query = { projectId, entityId: part, commit };
		const check = () => {
			if (!isCurrent()) throw Error('Project changed');
		};
		check();
		const detail = await bridge.entity(query);
		check();
		const design = detail.versions.find((d) => d.version === version);
		if (detail.id !== part || !design) throw Error('Design unavailable');
		const threads = detail.threads.filter((t) => t.version === version && !t.imageSha256);
		const rows = await Promise.all(
			threads.map((t) => bridge.messages({ ...query, threadId: t.id }))
		);
		check();
		return {
			images: design.images,
			messages: rows.flatMap((messages, i) =>
				messages.map((message) => ({ ...message, threadId: threads[i].id }))
			),
			consumers: (detail.relationships ?? [])
				.filter((row) => row.direction === 'used-by')
				.map((row) => row.id),
			image: async (image) => {
				check();
				const bytes = await bridge.image({ ...query, version, sha256: image.sha256 });
				check();
				return URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: 'image/png' }));
			},
			comment:
				writable && bridge.addComment && detail.latestVersion === version
					? commentWriter(bridge, check, selection)
					: undefined
		};
	};
}

function commentWriter(
	bridge: DesktopBridge,
	check: () => void,
	selection: Selection
): Review['comment'] {
	const { part, projectId, branch, commit, version } = selection;
	return async (text, requestId, threadId) => {
		check();
		const anchor = {
			branch,
			commit,
			entityId: part,
			version,
			imageSha256: null,
			region: null,
			state: null,
			viewport: null
		};
		const result = await bridge.addComment!({ projectId, requestId, text, anchor, threadId });
		check();
		if (result.projectId !== projectId) throw Error('Wrong project');
		if (result.kind === 'pending') return 'pending';
		const receipt = result.thread;
		if (
			(threadId && receipt.id !== threadId) ||
			receipt.anchor.entityId !== part ||
			receipt.anchor.version !== version ||
			receipt.anchor.commit !== commit ||
			receipt.anchor.branch !== branch ||
			!receipt.comments.some((c) => c.requestId === requestId && c.text === text)
		)
			throw Error('Comment not confirmed');
		return 'shared';
	};
}
