export async function executeOpenChat(input: Record<string, unknown>): Promise<Record<string, unknown>> {
	if (!input || typeof input !== 'object' || Array.isArray(input) || input.onOpenChat === undefined) {
		throw Object.assign(new Error('invalid open-chat input'), { code: 'INVALID_INPUT' });
	}
	if (
		input.chatAvailable !== true ||
		typeof input.id !== 'string' ||
		!input.id.trim() ||
		typeof input.title !== 'string' ||
		!input.title.trim()
	) {
		throw Object.assign(new Error('agent chat is unavailable'), { code: 'CHAT_UNAVAILABLE' });
	}
	const target = { itemId: input.id.trim(), title: input.title.trim() };
	if (typeof input.onOpenChat === 'function') {
		(input.onOpenChat as (target: { itemId: string; title: string }) => void)(target);
	}
	return {
		chatOpened: true,
		openedTarget: target
	};
}
