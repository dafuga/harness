export type StatusBadgeTone = 'warning' | 'success' | 'error';

export interface StatusBadgeProps {
	text: string;
	tone: StatusBadgeTone;
}
