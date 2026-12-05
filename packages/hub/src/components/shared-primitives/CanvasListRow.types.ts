// @harness-uid u_ec5rmvruvl
import type { DesignCanvasSummary } from '$reports/utils/planning-collaboration/designCanvas.types';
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

/** A canvas's recorded review. The list read does not send one yet (placeholder owner wfgz1w8wb6). */
export type CanvasReview = { state: 'waiting' | 'approved' | 'redraw'; approvedAt?: string };
export type ReviewedCanvas = DesignCanvasSummary & { review?: CanvasReview };
