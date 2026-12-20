export interface CheckHandoffSweepOutcome {
	itemId: string;
	action: 'waiting' | 'escalated' | 'acknowledged' | 'cleared';
}
