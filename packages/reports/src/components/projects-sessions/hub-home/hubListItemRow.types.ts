// @harness-uid u_hlrowtypes1
import type { HubListItem } from '$reports/lib/projects-sessions/hub-home/hubLists.types';

export interface HubListItemRowProps {
	item: HubListItem;
	index: number;
	totalActive: number;
	pendingDone?: boolean;
	isDragging?: boolean;
	isDropTarget?: boolean;
	readOnly?: boolean;
	onToggle: (itemId: string) => void;
	onUndoTick?: (itemId: string) => void;
	onEdit: (itemId: string, text: string) => void;
	onDelete: (itemId: string) => void;
	onMoveKeyboard?: (itemId: string, direction: 'up' | 'down') => void;
	onDragStart?: (itemId: string) => void;
	onDragOver?: (itemId: string) => void;
	onDrop?: (itemId: string) => void;
	onDragEnd?: () => void;
}
