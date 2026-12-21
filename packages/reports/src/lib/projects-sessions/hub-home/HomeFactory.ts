import type {
	HomeFactoryErrorCode,
	HomeFactoryOptions,
	HomeFactoryOverview,
	HomeFactoryResult,
	HomeStatusChip,
	HomeSummaryTile,
	OverviewCounts,
	OverviewCountsInput
} from './HomeFactory.types';
import { HOME_BREAKPOINTS, HOME_TILE_DEFS, buildCountStatusChips } from './homeStatusChips';

export type * from './HomeFactory.types';
export { aggregateHomeOverview, homePageTiles } from './homeOverviewProjection';

function createHomeError(code: HomeFactoryErrorCode, message: string): Error {
	return Object.assign(new Error(message), { code });
}

function isOfflineInput(input: unknown): boolean {
	if (typeof input === 'string') return input.trim().toLowerCase() === 'offline';
	if (!input || typeof input !== 'object' || Array.isArray(input)) return false;
	const record = input as Record<string, unknown>;
	return (
		record.offline === true ||
		record.online === false ||
		record.status === 'offline' ||
		record.connection === 'offline'
	);
}

function parseNonNegativeCount(value: unknown): number {
	let parsed = NaN;
	if (typeof value === 'number') parsed = value;
	else if (typeof value === 'string' && value.trim() !== '') parsed = Number(value);
	if (!Number.isFinite(parsed) || parsed < 0) {
		throw createHomeError('EMPTY_OVERVIEW', 'Live overview counts are invalid.');
	}
	return Math.trunc(parsed);
}

function optionalCount(value: unknown): number {
	return value == null ? 0 : parseNonNegativeCount(value);
}

/** @pure Reads authorized live overview counts without mutating input. */
export function readOverviewCounts(
	input: OverviewCountsInput | string | null | undefined
): OverviewCounts {
	if (input === null || input === undefined) {
		throw createHomeError('EMPTY_OVERVIEW', 'Live overview counts are missing.');
	}
	if (isOfflineInput(input)) throw createHomeError('OFFLINE', 'Live overview is offline.');
	if (typeof input !== 'object' || Array.isArray(input)) {
		throw createHomeError('EMPTY_OVERVIEW', 'Live overview counts are empty.');
	}
	const source = (
		input.counts && typeof input.counts === 'object' ? input.counts : input
	) as Record<string, unknown>;
	const fields = ['needsYou', 'activeTasks', 'reminders', 'projects', 'agents'] as const;
	if (fields.every((key) => source[key] === undefined || source[key] === null)) {
		throw createHomeError('EMPTY_OVERVIEW', 'Live overview counts are empty.');
	}
	return {
		needsYou: optionalCount(source.needsYou),
		activeTasks: optionalCount(source.activeTasks),
		reminders: optionalCount(source.reminders),
		projects: optionalCount(source.projects),
		agents: optionalCount(source.agents)
	};
}

/** @pure Derives quiet connection, sync, and quota status chips without full panels. */
export function deriveStatusChips(
	counts: OverviewCounts,
	options: HomeFactoryOptions = {}
): HomeStatusChip[] {
	if (options.offline) throw createHomeError('OFFLINE', 'Connection is offline.');
	return buildCountStatusChips(counts, options);
}

/** @pure Formats linked summary tiles and destinations for desktop, tablet, and phone. */
export function formatSummaryTiles(
	counts: OverviewCounts,
	chips: readonly HomeStatusChip[]
): HomeSummaryTile[] {
	const connection = chips.find((chip) => chip.id === 'connection');
	if (connection?.state === 'offline' || connection?.state === 'disconnected') {
		throw createHomeError('OFFLINE', 'Connection is offline.');
	}
	return HOME_TILE_DEFS.map((def) => {
		const chip = chips.find((entry) => entry.id === def.id);
		const count = counts[def.key];
		const tone: HomeSummaryTile['tone'] =
			def.id === 'needs-you' && count === 0 ? 'quiet' : (chip?.tone ?? def.defaultTone);
		return {
			id: def.id,
			label: chip?.label ?? `${count} ${def.fallback}`,
			count,
			tone,
			state: chip?.state ?? (count > 0 ? 'active' : 'none'),
			href: def.href,
			actionLabel: def.actionLabel,
			breakpoints: HOME_BREAKPOINTS
		};
	});
}

/** @pure Preserves ready, empty, and offline overview states cleanly. */
export function preserveEmptyOfflineStates(
	tiles: readonly HomeSummaryTile[],
	chips: readonly HomeStatusChip[],
	options: HomeFactoryOptions = {}
): HomeFactoryOverview {
	const offline = options.offline === true;
	const copied = tiles.map((tile) => ({ ...tile }));
	const totalCount = copied.reduce((sum, tile) => sum + tile.count, 0);
	const isEmpty = copied.length === 0 || totalCount === 0;
	let state: HomeFactoryOverview['state'] = 'ready';
	if (offline) state = 'offline';
	else if (isEmpty) state = 'empty';
	return {
		state,
		tiles: copied,
		statusChips: chips.map((chip) => ({ ...chip })),
		primaryActionDestinations: copied.map((tile) => tile.href),
		tileCount: copied.length,
		totalCount,
		isEmpty,
		isOffline: offline
	};
}

/** @pure Executes the HomeFactory pipeline without side effects. */
export function runHomeFactory(
	input: OverviewCountsInput | string | null | undefined,
	options: HomeFactoryOptions = {}
): HomeFactoryResult {
	try {
		if (options.offline) throw createHomeError('OFFLINE', 'Live overview is offline.');
		const counts = readOverviewCounts(input);
		const chips = deriveStatusChips(counts, options);
		const tiles = formatSummaryTiles(counts, chips);
		const overview = preserveEmptyOfflineStates(tiles, chips, options);
		return { state: overview.state, overview, counts };
	} catch (cause) {
		const code = (cause as { code?: HomeFactoryErrorCode }).code ?? 'EMPTY_OVERVIEW';
		const offline = code === 'OFFLINE';
		const chips: HomeStatusChip[] = [
			{
				id: 'connection',
				label: offline ? 'Offline' : 'Connected',
				tone: offline ? 'attention' : 'quiet',
				state: offline ? 'offline' : 'connected'
			}
		];
		const overview = preserveEmptyOfflineStates([], chips, { offline });
		return {
			state: overview.state,
			overview,
			error: {
				code,
				message: cause instanceof Error ? cause.message : 'Home overview is unavailable.'
			}
		};
	}
}
