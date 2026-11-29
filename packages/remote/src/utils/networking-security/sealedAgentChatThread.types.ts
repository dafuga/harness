// @harness-uid u_vcjvsqfjek
export interface AgentChatThread {
	conversation: string;
	title: string;
	project?: string;
	computer?: string;
	targetDevice?: string;
}

export interface SealedAgentChatThread {
	chatId: string;
	revision: number;
	envelope: string;
}
