import type {
	Review,
	ReviewTarget
} from '$reports/lib/projects-sessions/hub-home/prototypeReview.types';
export class PrototypePageReview {
	constructor(private readonly read: () => Promise<Review>) {}
	review = $state.raw<Review>();
	draft = $state('');
	context = $state('');
	error = $state(false);
	notice = $state('');
	sending = $state(false);
	replying = $state<string>();
	target = $state<ReviewTarget>();
	commentMode = $state(false);
	async refresh(keepCanvas = false) {
		this.error = false;
		if (!keepCanvas) this.review = undefined;
		try {
			const next = await this.read();
			this.review =
				keepCanvas && this.review?.html && next.html === this.review.html
					? { ...next, html: this.review.html }
					: next;
			return true;
		} catch {
			if (!keepCanvas || !this.review) this.error = true;
			return false;
		}
	}
	private message(text: string) {
		return this.context ? this.context + '\n' + text : text;
	}
	async send() {
		const post = this.review?.comment;
		const text = this.draft.trim();
		if (!post || !text || this.sending) return;
		this.sending = true;
		try {
			const state = await post(
				this.message(text),
				crypto.randomUUID(),
				this.replying,
				this.replying ? undefined : this.target
			);
			this.target = undefined;
			this.context = '';
			this.commentMode = false;
			this.draft = '';
			this.replying = undefined;
			this.notice =
				state === 'shared' ? 'Comment shared.' : 'Saved on this device. Waiting to share.';
			const refreshed = await this.refresh(Boolean(this.review?.html));
			if (!refreshed) this.notice += ' Reload to see the latest discussion.';
		} catch {
			this.notice = 'Comment not confirmed. Check the latest comments before sending again.';
			this.review = undefined;
			this.error = true;
		} finally {
			this.sending = false;
		}
	}
}
