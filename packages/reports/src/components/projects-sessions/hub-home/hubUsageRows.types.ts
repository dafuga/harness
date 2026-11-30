export interface HubUsageRow {
	id: string;
	name: string;
	tokens: string;
	share: string;
	/** Bar length, as a percentage of the window. */
	fill: number;
}
