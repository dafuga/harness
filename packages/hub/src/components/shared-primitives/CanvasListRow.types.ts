import type { StatusBadgeProps } from './StatusBadge.types';

export interface CanvasListItem {
	id: string;
	title: string;
	artboardCount: number;
	status: StatusBadgeProps;
}

export interface CanvasListRowProps {
	item: CanvasListItem;
	onSelect?: (id: string) => void;
}
