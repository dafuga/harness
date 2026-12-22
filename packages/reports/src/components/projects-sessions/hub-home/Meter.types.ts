export interface MeterProps {
	/** What is measured, such as CPU or parts built. */
	label: string;
	/** Percent, 0 to 100; null when nothing has been measured. */
	value?: number | null;
	shape?: 'bar' | 'ring';
	/** Words shown instead of the percent. */
	display?: string;
	/** A quiet line under the bar. */
	note?: string;
	/** Draws the measure in the warning colour. */
	warn?: boolean;
	/** Makes the ring a button that opens the details. */
	onOpen?: () => void;
}
