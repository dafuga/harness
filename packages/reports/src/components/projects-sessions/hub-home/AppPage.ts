import type { Review } from '$reports/lib/projects-sessions/hub-home/prototypeReview.types';
import type { AppCommentSubmit, AppEnvironmentComments } from './AppPage.types';
import type { AppPartSelection } from './AppWindow.types';
import type { AppEnvironmentItem } from './BrowserBar.types';

export function resolveScopedComments(
	env: AppEnvironmentItem | null,
	commentsByEnvironment: Readonly<Record<string, AppEnvironmentComments>>
): AppEnvironmentComments | null {
	if (!env) return null;
	const entry = commentsByEnvironment[env.id];
	if (!entry || entry.environmentId !== env.id) return null;
	if (entry.version && entry.version !== env.version) return null;
	return entry;
}

export function computeOpenCommentCounts(
	environments: readonly AppEnvironmentItem[],
	commentsByEnvironment: Readonly<Record<string, AppEnvironmentComments>>
): Record<string, number> {
	const counts: Record<string, number> = {};
	for (const env of environments) {
		const scoped = resolveScopedComments(env, commentsByEnvironment);
		counts[env.id] = scoped
			? (scoped.openCount ?? scoped.messages.length)
			: (env.openComments ?? 0);
	}
	return counts;
}

export function buildAppReview(
	env: AppEnvironmentItem | null,
	scoped: AppEnvironmentComments | null,
	send?: Review['comment']
): Review | null {
	if (!env) return null;
	const canWrite = Boolean(send) && (scoped?.canComment ?? true);
	return {
		images: [],
		messages: scoped ? [...scoped.messages] : [],
		consumers: scoped?.consumers ? [...scoped.consumers] : [],
		image: async () => '',
		comment: canWrite ? send : undefined
	};
}

export function makeCommentSender(
	submit: AppCommentSubmit | undefined,
	getTarget: () => {
		projectId: string;
		env: AppEnvironmentItem | null;
		selectedPart: AppPartSelection | null;
		currentPage: string;
		comparison?: { version: string; page: string };
	}
): Review['comment'] {
	if (!submit) return undefined;
	return async (text, requestId, threadId) => {
		const { projectId, env, selectedPart, currentPage, comparison } = getTarget();
		if (!env) return 'pending';
		const part = selectedPart?.environmentId === env.id ? selectedPart.part : undefined;
		return submit({
			projectId,
			environmentId: env.id,
			version: env.version,
			text,
			requestId,
			threadId,
			...(comparison && !threadId
				? { compareVersion: comparison.version, page: comparison.page }
				: { part, page: currentPage || undefined })
		});
	};
}

export async function runCommentSubmit(
	send: Review['comment'],
	draft: string,
	replying?: string,
	requestId: string = crypto.randomUUID()
): Promise<{ ok: boolean; notice: string; confirmed?: boolean }> {
	const text = draft.trim();
	if (!text || !send) return { ok: false, notice: '' };
	try {
		const state = await send(text, requestId, replying);
		const notice =
			state === 'shared' ? 'Comment shared.' : 'Saved on this device. Waiting to share.';
		return { ok: true, notice, confirmed: state === 'shared' };
	} catch {
		return {
			ok: false,
			notice: 'Comment not confirmed. Check the latest comments before sending again.'
		};
	}
}

export const SCREEN_SIZE_OPTIONS = [
	{ value: 'desktop', label: 'Desktop' },
	{ value: 'tablet', label: 'Tablet' },
	{ value: 'phone', label: 'Phone' }
];
