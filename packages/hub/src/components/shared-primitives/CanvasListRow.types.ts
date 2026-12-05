// @harness-uid u_ec5rmvruvl
import type { StatusBadgeProps } from './StatusBadge.types';

export interface CanvasListItem {
	id: string;
	title: string;
	artboardCount: number;
	/** Absent when no review state is recorded for the canvas. */
	status?: StatusBadgeProps;
}

export interface CanvasListRowProps {
	item: CanvasListItem;
	onSelect?: (id: string) => void;
}
