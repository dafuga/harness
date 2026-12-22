import { expect, test } from 'vitest';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { GameDocumentRepository } from '../../../../game/src/repositories/game-authoring/GameDocumentRepository';
import { exampleDocument } from '../../../../game/src/utils/game-authoring/keyDoor';
import {
	addLevel,
	checkLevel,
	openGameProject,
	saveLevels,
	writeBrief
} from '../../../src/lib/factories/GameFactory';
import type { GameHost } from '../../../src/lib/factories/GameFactory';

test('two open pages share one saved game and the older one never overwrites', async () => {
	const root = await mkdtemp(join(tmpdir(), 'game-factory-'));
	try {
		await writeFile(join(root, 'game.json'), JSON.stringify(exampleDocument()));
		const repository = new GameDocumentRepository(root);
		const host: GameHost = {
			gameRead: ({ commit }) => repository.read(commit),
			gameSave: (input) => repository.save(input.document, input.expectedRevision)
		};
		const page = await openGameProject(host, { projectId: 'p' });
		const editor = await openGameProject(host, { projectId: 'p' });
		const level = page.document.views[0].id;
		const newer = writeBrief(editor.document, level, 'Saved in the editor');
		expect((await saveLevels(host, 'p', { ...editor, document: newer })).saved).toBe(true);
		const stale = writeBrief(page.document, level, 'Typed on the older page');
		expect(await saveLevels(host, 'p', { ...page, document: stale })).toMatchObject({
			saved: false,
			conflict: true
		});
		const now = await openGameProject(host, { projectId: 'p' });
		expect(now.document.views[0].planning?.description).toBe('Saved in the editor');
	} finally {
		await rm(root, { recursive: true, force: true });
	}
});

test('a level that cannot be played is named and refused; old versions are read-only', async () => {
	const game = exampleDocument();
	const level = game.views[0].id;
	expect(checkLevel(game, level)).toEqual([]);
	const broken = structuredClone(game);
	broken.views[0].checkpoints[0].requires = ['nowhere'];
	expect(checkLevel(broken, level)).toEqual(['Unknown checkpoint: nowhere']);
	const added = addLevel(game);
	expect(checkLevel(added.document, added.viewId)).toEqual([]);
	let saves = 0;
	const host: GameHost = {
		gameRead: async () => ({ document: broken, revision: 'r' }),
		gameSave: async () => ({ revision: String((saves += 1)) })
	};
	const open = await openGameProject(host, { projectId: 'p' });
	expect((await saveLevels(host, 'p', open)).saved).toBe(false);
	const old = await openGameProject(host, { projectId: 'p', commit: 'a'.repeat(40) });
	expect(old.readonly).toBe(true);
	expect((await saveLevels(host, 'p', { ...old, document: game })).saved).toBe(false);
	expect(saves).toBe(0);
});
