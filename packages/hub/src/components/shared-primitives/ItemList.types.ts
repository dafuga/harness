import type { CanvasListItem } from './CanvasListRow.types';

export interface ItemListProps {
	items: readonly CanvasListItem[];
	onSelect?: (id: string) => void;
}
