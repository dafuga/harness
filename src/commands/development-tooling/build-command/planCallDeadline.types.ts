// @harness-uid u_kw7hf3onif
/** One try of a model call: it is stopped through the signal, and says when it is admitted to run. */
export type DeadlineCall<T> = (signal: AbortSignal, admitted: () => void) => Promise<T>;
export type DeadlineOptions = {
	stage: string;
	/** The run folder a stopped plan leaves behind. */
	run: string;
	deadlineMs: number;
	noticeMs: number;
	report: (line: string) => void;
};
