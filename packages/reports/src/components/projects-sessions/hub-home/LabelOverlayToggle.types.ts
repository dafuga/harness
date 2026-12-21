export interface LabelOverlayToggleProps {
	readonly labelsOn?: boolean;
	readonly disabled?: boolean;
	readonly onToggle?: (next: boolean) => void;
}
