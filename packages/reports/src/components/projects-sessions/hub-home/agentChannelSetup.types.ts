// @harness-uid u_6hyusxeqpu
export interface AgentChannelChoice {
	id: string;
	revision: string;
	platform: 'slack' | 'telegram';
	installation: string;
	name: string;
	state: 'available' | 'connected' | 'occupied';
}

export interface AgentChannelChoices {
	mock: boolean;
	rooms: AgentChannelChoice[];
}
