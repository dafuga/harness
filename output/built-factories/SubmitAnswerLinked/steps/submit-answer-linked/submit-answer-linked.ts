// Browser only. LinkedReadsService owns the encrypted channel and validates Mac payloads.
import type { LinkedReadsService } from '../../../../../packages/hub/src/services/networking-security/LinkedReadsService';
import type {
	HomeChatInput,
	HomeOpenAsk
} from '../../../../../packages/reports/src/lib/projects-sessions/hub-home/hubHome.types';

export async function executeSubmitAnswerLinked(
	message: HomeChatInput,
	ask: HomeOpenAsk,
	client: Pick<LinkedReadsService, 'send'>
) {
	const refused = { id: message.id, status: 'refused' as const };
	if (
		message.kind !== 'answer' ||
		!message.id ||
		message.itemId !== ask.itemId ||
		message.agentId !== ask.agentId ||
		message.question !== ask.question ||
		!message.text.trim() ||
		message.text.length > 2000
	)
		return refused;
	const { option } = message;
	if (
		option !== undefined &&
		(!Number.isInteger(option) || option < 1 || ask.options[option - 1]?.label !== message.text)
	)
		return refused;
	if (ask.confirm ? !option || message.confirmed !== true : message.confirmed !== undefined)
		return refused;
	const { id, itemId, agentId, question, text } = message;
	return client.send({
		id,
		itemId,
		agentId,
		question,
		text,
		kind: 'answer',
		...(option ? { option } : {}),
		...(ask.confirm ? { confirmed: true } : {})
	});
}
