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
	drafts = $state<Record<string, string>>({});
	sending = $state(false);
	private project?: string;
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

	initialize(scope: string) {
		this.drafts[scope] ??= '';
	}
	reset(id: string) {
		const changed = !!this.project && this.project !== id;
		this.project = id;
		if (changed) this.size = this.selectedEnvId = this.previousEnvId = null;
		return changed;
	}
	async submit(
		post: Review['comment'] | undefined,
		scope: string,
		context: string,
		replying?: string
	) {
		const text = this.drafts[scope]?.trim();
		if (!post || this.sending || !text || !scope) return;
		this.sending = true;
		try {
			const result = await runCommentSubmit(post, context ? context + '\n' + text : text, replying);
			if (result.ok) this.drafts[scope] = '';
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
