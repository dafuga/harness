export interface StartAndDropSteps {
	dispatch: () => Promise<void>;
	tmux: (...args: string[]) => string;
	restart: () => void;
	/** Resolves once the first session has a conversation, so the kill is a mid-work crash. */
	booted: () => Promise<void>;
}
