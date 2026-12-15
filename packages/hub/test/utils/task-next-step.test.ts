import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { mac, task } from '../support/linkedReadsMac';
import { parseWorkBoard, parseTasksBoard } from '../../src/routes/api/hub-home/linkedReadPayload';

test('MOCK the image alone enlarges and corner pills float without blocking scrolling', () => {
	const picture = readFileSync('../../output/TaskPictureCard/TaskPictureCard.svelte', 'utf8');
	expect(picture).toContain('Enlarge picture');
	expect(picture).toContain('cursor: zoom-in');
	expect(picture).not.toContain('<svg');
	const shell = readFileSync('../reports/src/built/components/HubPagesShell.layout.css', 'utf8');
	const actions = shell.split('.hub-shell .corner-actions {')[1].split('}')[0];
	expect(actions).toContain('position: absolute');
	expect(actions).toContain('pointer-events: none');
	expect(actions).toContain('background: transparent');
});

test('MOCK linked boards only accept their own scope and bounded instruction', async () => {
	const { ask } = mac([task('example123')]);
	const board = await ask('homeTasksBoard');
	const card = board.columns.flatMap((part: { cards: unknown[] }) => part.cards)[0];
	const nextStep = { scope: 'personal', text: 'Check the schedule' };
	Object.assign(card, { nextStep });
	expect(JSON.stringify(parseWorkBoard(board))).not.toContain(nextStep.text);
	expect(JSON.stringify(parseTasksBoard(board))).toContain(nextStep.text);
	nextStep.scope = 'work';
	expect(JSON.stringify(parseTasksBoard(board))).not.toContain(nextStep.text);
	expect(JSON.stringify(parseWorkBoard(board))).toContain(nextStep.text);
	nextStep.text = 'z'.repeat(501);
	expect(JSON.stringify(parseWorkBoard(board))).not.toContain(nextStep.text);
});

test('MOCK only the pinned Mac and matching instruction and task may confirm', async () => {
	const { linkedFeedback } =
		await import('../../src/components/projects-sessions/feedbackDelivery');
	const input = {
		kind: 'next-step' as const,
		scope: 'personal' as const,
		itemId: 'example123',
		id: crypto.randomUUID(),
		text: 'Review the schedule'
	};
	const writes: string[] = [];
	const client = {
		submitFeedback: async (host: string) => {
			writes.push(host);
			return { status: 'sent', id: input.id, itemId: 'other12345' };
		}
	};
	await expect(linkedFeedback(client, '')(input)).rejects.toThrow();
	await expect(linkedFeedback(client, 'a'.repeat(40))(input)).rejects.toThrow('Unconfirmed');
	expect(writes).toEqual(['a'.repeat(40)]);
});
