import type { LinkedReadsService } from '../../services/networking-security/LinkedReadsService';

export interface Feedback {
	kind: 'feedback';
	id: string;
	path: string;
	width: number;
	target: string;
	text: string;
	note: string;
	picture: string;
}
export type Sender = (input: Feedback) => Promise<void>;

export function feedbackSender(mode: string, mock: string | undefined, connect: () => Sender) {
	if (!mock) return { mock: false, send: connect() };
	if (!['test', 'development'].includes(mode) || !['success', 'failure'].includes(mock))
		throw new Error('Feedback simulation unavailable');
	return {
		mock: true,
		send: async (_input: Feedback) => {
			console.info('MOCK feedback', mock);
			if (mock === 'failure') throw new Error('MOCK unavailable');
		}
	};
}

/** Only the pinned linked Mac receives the write, even after an ambiguous timeout. */
export function linkedFeedback(
	client: Pick<LinkedReadsService, 'submitFeedback'>,
	host: string
): Sender {
	return async (input) => {
		if (
			!/^[a-f0-9]{40}$/.test(host) ||
			new TextEncoder().encode(JSON.stringify(input)).length > 60000
		)
			throw new Error('Unavailable');
		const receipt = (await client.submitFeedback(host, input)) as Record<string, unknown> | null;
		if (
			receipt?.id !== input.id ||
			receipt.status !== 'sent' ||
			typeof receipt.itemId !== 'string' ||
			!/^[a-z0-9]{10}$/.test(receipt.itemId)
		)
			throw new Error('Unconfirmed');
	};
}
