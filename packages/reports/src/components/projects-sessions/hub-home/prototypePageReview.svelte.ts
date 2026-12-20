import type {
	CompareCommentTarget,
	Review,
	ReviewTarget
} from '$reports/lib/projects-sessions/hub-home/prototypeReview.types';

export type PrototypeComparisonDraft = {
	note: string;
	version: string;
	page: string;
	part?: string;
};

function finishMessage(state: 'shared' | 'pending', hasCompare: boolean) {
	if (state !== 'shared') return 'Saved on this device. Waiting to share.';
	return hasCompare ? 'Sent to session.' : 'Comment shared.';
}

export class PrototypePageReview {
	constructor(private readonly read: () => Promise<Review>) {}
	review = $state.raw<Review>();
	draft = $state('');
	comparison = $state<PrototypeComparisonDraft>();
	activeCommentId = $state<string>();
	error = $state(false);
	notice = $state('');
	sending = $state(false);
	replying = $state<string>();
	target = $state<ReviewTarget>();
	commentMode = $state(false);
	private pendingSend: { signature: string; id: string } | undefined;
	get context() {
		return this.replying ? '' : (this.comparison?.note ?? '');
	}
	get sendToSession() {
		return Boolean(this.review?.sendToSession && this.comparison && !this.replying);
	}
	selectComparison(note: string, version: string, page: string, part?: string) {
		this.comparison = { note, version, page, part };
		this.commentMode = note.endsWith('whole page');
		this.target = undefined;
		this.replying = undefined;
		this.notice = '';
	}
	clearComparison() {
		this.comparison = undefined;
		this.commentMode = false;
		this.pendingSend = undefined;
	}
	async refresh(keepCanvas = false) {
		this.error = false;
		if (!keepCanvas) this.review = undefined;
		try {
			const next = await this.read();
			const sameHtml = keepCanvas && this.review?.html && next.html === this.review.html;
			this.review = sameHtml ? { ...next, html: this.review!.html } : next;
			return true;
		} catch {
			if (!keepCanvas || !this.review) this.error = true;
			return false;
		}
	}
	private nextRequestId(signature?: string) {
		if (!signature) return crypto.randomUUID();
		if (this.pendingSend?.signature === signature) return this.pendingSend.id;
		const id = crypto.randomUUID();
		this.pendingSend = { signature, id };
		return id;
	}
	private resolveSendTarget(text: string) {
		const cmp = this.replying ? undefined : this.comparison;
		const compare: CompareCommentTarget | undefined =
			cmp && this.review?.sendToSession
				? { version: cmp.version, page: cmp.page, ...(cmp.part ? { part: cmp.part } : {}) }
				: undefined;
		const body = cmp ? cmp.note + '\n' + text : text;
		const signature = compare && cmp ? JSON.stringify([cmp, text]) : undefined;
		return { compare, body, requestId: this.nextRequestId(signature) };
	}
	private completeSend(state: 'shared' | 'pending', compare: boolean, requestId: string) {
		if (compare && state === 'shared') this.activeCommentId = requestId;
		this.pendingSend = this.target = this.comparison = this.replying = undefined;
		this.commentMode = false;
		this.draft = '';
		this.notice = finishMessage(state, compare);
	}
	private async dispatch(text: string) {
		const { compare, body, requestId } = this.resolveSendTarget(text);
		const sessionPost = compare ? this.review?.sendToSession : undefined;
		const target = this.replying ? undefined : this.target;
		const state = sessionPost
			? await sessionPost(body, requestId, compare!)
			: await this.review!.comment!(body, requestId, this.replying, target);
		return { state, compare, requestId };
	}
	async send() {
		const text = this.draft.trim();
		if ((!this.review?.comment && !this.sendToSession) || !text || this.sending) return;
		this.sending = true;
		try {
			const { state, compare, requestId } = await this.dispatch(text);
			this.completeSend(state, Boolean(compare), requestId);
			if (!(await this.refresh(Boolean(this.review?.html)))) {
				this.notice += ' Reload to see the latest discussion.';
			}
		} catch {
			this.notice = 'Comment not confirmed. Check the latest comments before sending again.';
			this.review = undefined;
			this.error = true;
		} finally {
			this.sending = false;
		}
	}
}
