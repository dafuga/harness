import {
	keepUnsentComment,
	readUnsentComment,
	type UnsentCommentPlace
} from '../../../../../hub/src/lib/factories/CommentsFactory.unsent';
import type { AppPageProps } from './AppPage.types';
import type { AppEnvironmentItem } from './BrowserBar.types';
import type { AppPartSelection, AppScreenSize } from './AppWindow.types';
import {
	runCommentSubmit,
	makeCommentSender,
	buildAppReview,
	resolveScopedComments
} from './AppPage';
import type { Review } from '$reports/lib/projects-sessions/hub-home/prototypeReview.types';
export class AppPageControls {
	activeComparison = $state<Record<string, string>>({});
	drafts = $state<Record<string, string>>({});
	sending = $state(false);
	private project?: string;
	private readonly pending = new Map<string, { signature: string; id: string }>();
	size = $state<AppScreenSize | null>(null);
	active(props: AppPageProps) {
		const id = this.selectedEnvId ?? props.initialEnvironmentId;
		return props.environments.find((row) => row.id === id) ?? props.environments[0] ?? null;
	}
	review(
		props: AppPageProps,
		env: AppEnvironmentItem | null,
		selectedPart: AppPartSelection | null,
		{
			currentPage,
			comparison
		}: { currentPage: string; comparison?: { version: string; page: string } }
	) {
		const scoped = resolveScopedComments(env, props.commentsByEnvironment ?? {});
		const sender = makeCommentSender(props.onSubmitComment, () => ({
			projectId: props.projectId,
			env,
			selectedPart,
			comparison,
			currentPage
		}));
		return buildAppReview(env, scoped, sender);
	}

	private readonly places = new Map<string, UnsentCommentPlace>();
	initialize(scope: string, place: UnsentCommentPlace) {
		if (this.places.has(scope)) return;
		this.places.set(scope, place);
		this.drafts[scope] = readUnsentComment(place, () => localStorage);
	}
	edit(scope: string, text: string) {
		this.drafts[scope] = text;
		const place = this.places.get(scope);
		if (place) keepUnsentComment(place, text, () => localStorage);
	}
	reset(id: string) {
		const changed = !!this.project && this.project !== id;
		this.project = id;
		if (changed) this.size = this.selectedEnvId = this.previousEnvId = null;
		return changed;
	}
	private requestId(scope: string, signature: string) {
		const prior = this.pending.get(scope);
		if (prior?.signature === signature) return prior.id;
		const id = crypto.randomUUID();
		this.pending.set(scope, { signature, id });
		return id;
	}
	private acknowledge(scope: string, text: string, id?: string) {
		if (id) this.activeComparison[scope] = id;
		this.pending.delete(scope);
		if (this.drafts[scope]?.trim() === text) this.edit(scope, '');
	}
	async submit(
		post: Review['comment'] | undefined,
		scope: string,
		context: { note: string; version: string; page: string } | undefined,
		replying?: string
	) {
		const text = this.drafts[scope]?.trim();
		if (!post || this.sending || !text || !scope) return;
		this.sending = true;
		try {
			const id = context ? this.requestId(scope, JSON.stringify([context, text])) : undefined;
			const body = context ? context.note + '\n' + text : text;
			const result = await runCommentSubmit(post, body, replying, id);
			if (result.ok) this.acknowledge(scope, text, result.confirmed ? id : undefined);
			return result;
		} finally {
			this.sending = false;
		}
	}

	selectedEnvId = $state<string | null>(null);
	previousEnvId = $state<string | null>(null);
	pick(props: AppPageProps, active: AppEnvironmentItem | null, id: string) {
		if (!props.environments.some((item) => item.id === id)) return false;
		if (active && active.id !== id) this.previousEnvId = active.id;
		this.selectedEnvId = id;
		props.onPickEnvironment?.(id);
		return true;
	}
	undo(pick: (id: string) => void) {
		if (this.previousEnvId) pick(this.previousEnvId);
		this.previousEnvId = null;
	}
}
