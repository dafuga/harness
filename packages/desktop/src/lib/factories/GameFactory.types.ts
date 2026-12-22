import type { GameDocument } from '../../../../game/src/models/game-authoring/Game.types';
import type { DesktopBridge } from '../../models/development-tooling/DesktopBridge.types';

/** What the factory needs of the Mac app: reading, saving and reading a checkpoint's picture. */
export type GameHost = Pick<DesktopBridge, 'gameRead' | 'gameSave' | 'gameImageRead'>;

export interface GameSource {
	projectId: string;
	commit?: string;
	readonly?: boolean;
}

export interface OpenedGame {
	document: GameDocument;
	revision: string;
	readonly: boolean;
}

export type SavedGame =
	| { saved: true; revision: string }
	| { saved: false; reason: string; conflict: boolean };
