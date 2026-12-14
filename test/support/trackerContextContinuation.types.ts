export interface HandoffRunFixture {
	itemId: string;
	tmux: string;
	createdAt: number;
	cli: 'codex' | 'claude';
	model: string;
	effort: string;
}
