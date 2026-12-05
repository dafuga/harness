// @harness-uid u_pohjlbui32
export type StatusBadgeTone = 'warning' | 'success' | 'error' | 'neutral';

export interface StatusBadgeProps {
	text: string;
	tone: StatusBadgeTone;
}
