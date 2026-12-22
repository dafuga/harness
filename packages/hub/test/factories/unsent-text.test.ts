import { expect, it } from 'vitest';
import { keepUnsentMessage, readUnsentMessage } from '../../src/lib/factories/chatFactory.unsent';
import {
	keepUnsentComment,
	readUnsentComment
} from '../../src/lib/factories/CommentsFactory.unsent';

function memory() {
	const saved: Record<string, string> = {};
	const store = {
		getItem: (key: string) => saved[key] ?? null,
		setItem: (key: string, value: string) => void (saved[key] = value)
	};
	return { saved, open: () => store };
}
const scope = {
	accountId: 'u',
	instanceId: 'i',
	target: 'agent',
	agentId: 'a/1',
	itemId: 't'
} as const;

it('keeps a message until it is accepted, under its account', () => {
	const { saved, open } = memory();
	const draft = { scope, id: 'm1', text: 'hello', state: 'failed' } as const;
	keepUnsentMessage(draft, open);
	expect(Object.keys(saved)).toEqual(['harness.hub.unsentMessage.u/i/agent/a%2F1/t']);
	expect(readUnsentMessage(scope, open)).toEqual({ ...draft, state: 'editing' });
	expect(readUnsentMessage({ ...scope, accountId: 'other' }, open)).toBeNull();
	keepUnsentMessage({ ...draft, state: 'accepted' }, open);
	expect(readUnsentMessage(scope, open)).toBeNull();
	expect(keepUnsentMessage({ ...draft, scope: { ...scope, accountId: ' ' } }, open)).toBe(false);
});

it('keeps comment text per account and place', () => {
	const { saved, open } = memory();
	const place = { account: 'u', project: 'p', target: 'part' };
	keepUnsentComment(place, 'note', open);
	expect(saved).toEqual({ 'harness.hub.unsentComment.u/p/part': 'note' });
	expect(readUnsentComment(place, open)).toBe('note');
	expect(readUnsentComment({ ...place, account: 'other' }, open)).toBe('');
	keepUnsentComment(place, '', open);
	expect(readUnsentComment(place, open)).toBe('');
	expect(keepUnsentComment({ ...place, account: '' }, 'x', open)).toBe(false);
});
