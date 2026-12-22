import { rememberOnDevice } from '../../../../factory-runtime/src/workflows/factory-line/modules/rememberOnDevice';
import type { OpenDeviceStore } from '../../../../factory-runtime/src/workflows/factory-line/modules/rememberOnDevice.types';
import { validateDocument } from '../../../../game/src/validators/game-authoring/gameDocument';
import type { GameDocument, GameView } from '../../../../game/src/models/game-authoring/Game.types';
import type { GameHost, GameSource, OpenedGame, SavedGame } from './GameFactory.types';

export type * from './GameFactory.types';

const device = rememberOnDevice({ format: 'text' });
const levelKey = (projectId: string) => `harness.game.openLevel.${projectId}`;

/** An older version, or a host that cannot save, opens read-only. */
export async function openGameProject(host: GameHost, source: GameSource): Promise<OpenedGame> {
	if (!host.gameRead) throw new Error('Games open in the Mac app.');
	const { projectId, commit } = source;
	const read = await host.gameRead({ projectId, ...(commit ? { commit } : {}) });
	return { ...read, readonly: Boolean(source.readonly || commit || !host.gameSave) };
}

/** Why this level cannot be played: the game's own rules, for the faults this level brings. */
export function checkLevel(document: GameDocument, viewId: string): string[] {
	const without = {
		...document,
		views: document.views.map((view) =>
			view.id === viewId
				? { ...view, checkpoints: [], planning: undefined, world: undefined }
				: view
		)
	};
	const elsewhere = validateDocument(without);
	return validateDocument(document).filter((problem) => !elsewhere.includes(problem));
}

/** A new, empty level of the same kind as the last one, under an id no level has. */
export function addLevel(document: GameDocument): { document: GameDocument; viewId: string } {
	let number = document.views.length + 1;
	while (document.views.some((view) => view.id === `level-${number}`)) number += 1;
	const level: GameView = {
		id: `level-${number}`,
		title: `Level ${number}`,
		dimension: document.views.at(-1)?.dimension ?? '2d',
		style: document.views.at(-1)?.style ?? 'plain',
		checkpoints: []
	};
	return { document: { ...document, views: [...document.views, level] }, viewId: level.id };
}

/** The level brief, kept with the level's plan; its concept is left as it was. */
export function writeBrief(document: GameDocument, viewId: string, brief: string): GameDocument {
	return {
		...document,
		views: document.views.map((view) =>
			view.id === viewId
				? {
						...view,
						planning: {
							...view.planning,
							concept: view.planning?.concept ?? view.title,
							description: brief
						}
					}
				: view
		)
	};
}

/**
 * Saves levels and checkpoints on this computer. The revision it was opened at goes with it,
 * so a page that is behind a newer save is refused and keeps its changes on screen.
 */
export async function saveLevels(
	host: GameHost,
	projectId: string,
	opened: OpenedGame
): Promise<SavedGame> {
	const refused = (reason: string, conflict = false) =>
		({ saved: false, reason, conflict }) as const;
	if (opened.readonly || !host.gameSave) return refused('This version is read-only.');
	const problems = validateDocument(opened.document);
	if (problems.length) return refused(problems.join(' '));
	try {
		const { revision } = await host.gameSave({
			projectId,
			document: opened.document,
			expectedRevision: opened.revision
		});
		return { saved: true, revision };
	} catch (cause) {
		const reason = cause instanceof Error ? cause.message : 'The game could not be saved.';
		return refused(reason, /changed\. Reload/.test(reason));
	}
}

export function keepOpenLevel(projectId: string, viewId: string, open: OpenDeviceStore): boolean {
	return device.write(open, levelKey(projectId), viewId);
}

export function readOpenLevel(projectId: string, open: OpenDeviceStore): string | null {
	const value = device.read(open, levelKey(projectId));
	return typeof value === 'string' ? value : null;
}
