// @harness-uid u_lnbgfngx42

/** A step with an explicit completion state. */
export interface StepRowEntry {
	/** Visible step label. */
	title: string;
	/** Whether the step is complete. Incomplete steps show a hollow marker. */
	done: boolean;
}

/** A step label. Plain strings are treated as completed steps. */
export type StepRowItem = string | StepRowEntry;

export interface StepRowProps {
	/** Ordered steps, shown top to bottom. */
	rows: StepRowItem[];
}
