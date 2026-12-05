// @harness-uid u_pohjlbui32
export type StatusBadgeTone = 'warning' | 'success' | 'error';

export interface StatusBadgeProps {
	text: string;
	tone: StatusBadgeTone;
}
