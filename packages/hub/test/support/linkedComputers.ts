import { vi } from 'vitest';
import { LinkedReadsService } from '../../src/services/networking-security/LinkedReadsService';
import type { BrowserComputerService } from '../../src/services/networking-security/BrowserComputerService';
import type { BrowserApi } from '../../src/utils/browserApi';
import type { HomeChatInput } from '../../../reports/src/lib/projects-sessions/hub-home/hubHome.types';
import { RemoteFailure } from '../../../remote/src/index';

export const at = '2026-12-14T09:00:00.000Z';
export const ask = (itemId: string, since = at) => ({
	itemId,
	agentId: 'harness',
	agentName: 'harness',
	title: 'Invented task',
	question: `Invented question ${itemId}?`,
	options: [
		{ label: 'Yes', effect: 'Go on', recommended: true },
		{ label: 'No', effect: 'Stop' }
	],
	since
});
export const answer = (asks: object[], total = asks.length) => ({
	version: 1,
	status: 'ready',
	readAt: at,
	total,
	asks
});
export const message = (itemId: string, change: Partial<HomeChatInput> = {}) =>
	({
		id: '7b0f3f0e-6f0a-4c67-9d52-0d4f9f6a3c11',
		agentId: 'harness',
		itemId,
		kind: 'answer',
		question: `Invented question ${itemId}?`,
		text: 'Yes',
		option: 1,
		...change
	}) as HomeChatInput;

export function links(
	answers: (() => Promise<unknown>)[],
	listed: boolean[] | Error = answers.map(() => true)
) {
	const made = answers.map((read) => ({
		request: vi.fn(read),
		chat: vi.fn(async (input: object) => ({ ...input, status: 'sent' }) as unknown),
		close: vi.fn()
	}));
	const id = (index: number) => String(index).repeat(64);
	const get = vi.fn(async () => {
		if (listed instanceof Error) throw listed;
		return {
			computers: listed.map((online, index) => ({
				hostId: id(index),
				name: `Mac ${index}`,
				online
			}))
		};
	});
	const create = vi.fn(
		(hostId: string) => made[Number(hostId[0])] as unknown as BrowserComputerService
	);
	const service = new LinkedReadsService({ get } as unknown as BrowserApi, 'actor', create);
	return { service, made, create, get };
}

export const failure =
	(code: RemoteFailure['code']): (() => Promise<unknown>) =>
	async () => {
		throw new RemoteFailure(code);
	};
