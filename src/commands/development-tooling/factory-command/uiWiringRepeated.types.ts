/** One nested field of a repeated DOM item, selector relative to the item root. */
export interface RepeatedItemField {
	selector: string;
	label: string;
}

/** Inventory item after repeated-example collapse (superset of the stored wiring item). */
export interface RepeatedInventoryItem {
	kind: 'action' | 'field' | 'route';
	selector: string;
	label: string;
	component?: string;
	route?: string;
	itemFields?: RepeatedItemField[];
}

/** The single interactive affordance repeated inside every DOM item, if any. */
export interface RepeatedOpen {
	selector: string;
	label: string;
	route?: string;
}

/** One repeated sibling structure detected in actual artboard DOM. */
export interface RepeatedCollection {
	containerSelector: string;
	itemFields: RepeatedItemField[];
	open?: RepeatedOpen;
}
