export async function executeResolveChat(input: Record<string, unknown>): Promise<Record<string, unknown>> {
	if (
		!input ||
		typeof input !== 'object' ||
		Array.isArray(input) ||
		typeof input.id !== 'string' ||
		!input.id.trim() ||
		typeof input.title !== 'string' ||
		!input.title.trim()
	) {
		throw Object.assign(new Error('invalid resolve-chat input'), { code: 'INVALID_INPUT' });
	}
	const id = input.id.trim();
	const title = input.title.trim();
	const agent = typeof input.agent === 'string' ? input.agent.trim() : '';
	const eligibleAgent = agent.length > 0 && !/^chief(?:\s+of\s+staff)?$/i.test(agent);
	const chatAvailable = Boolean(
		input.chatHandlerAvailable === true && input.offline !== true && eligibleAgent
	);
	return {
		chatAvailable,
		chatTarget: chatAvailable ? { itemId: id, title, agent } : null
	};
}
