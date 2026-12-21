// @harness-uid u_uszbsvztol
export interface AskAlert {
	item: string;
	text: string;
}

/** Sends a Chief of Staff question; the real one runs `tracker alert`, the fake one records it. */
export interface AskNotifier {
	kind: 'tracker' | 'tracker-note' | 'fake';
	sent: AskAlert[];
	alert(item: string, text: string): Promise<void>;
}

export interface CommitAndAskInput {
	root: string;
	/** Repository-relative paths; the commit holds only these files. */
	files: string[];
	message: string;
	/** Question text; the commit id is appended so the answer is pinned to it. */
	question: string;
	item?: string;
	notifier: AskNotifier;
}

export interface CommitAndAskResult {
	commit: string;
	files: string[];
	item: string;
	text: string;
	notifier: AskNotifier['kind'];
	sent: AskAlert[];
}
