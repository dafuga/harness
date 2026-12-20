import type {
	SearchQueryInput,
	SearchOpenedItem,
	SearchRemoteResponse,
	SearchResultGroup,
	SearchResultItem,
	SearchState
} from './SearchFactory.types';
import {
	SEARCH_INDEX_BEHIND_NOTICE,
	SEARCH_NO_MATCHES_NOTICE,
	SEARCH_NO_MATCHES_SUGGESTION,
	SEARCH_OFFLINE_EMPTY_NOTICE,
	SEARCH_OFFLINE_NOTICE
} from './SearchFactory';

export const OFFLINE_FLAGS = {
	offlineFallback: true,
	indexBehind: false,
	catchUpScheduled: false
};

export const flattenRemote = (r: SearchRemoteResponse): SearchResultItem[] =>
	r.results ?? r.groups?.flatMap((g) => g.items) ?? [];

const toResultsByKind = (groups: SearchResultGroup[]): SearchState['resultsByKind'] =>
	Object.fromEntries(groups.map((g) => [g.kind, g.items]));

export function buildSearchState(
	input: Required<Pick<SearchQueryInput, 'text' | 'kind'>>,
	groups: SearchResultGroup[],
	openedLast: SearchOpenedItem[],
	flags: { offlineFallback: boolean; indexBehind: boolean; catchUpScheduled: boolean }
): SearchState {
	const noMatches = input.text.trim().length > 0 && groups.length === 0;
	let notice: string | null = flags.indexBehind ? SEARCH_INDEX_BEHIND_NOTICE : null;
	if (flags.offlineFallback)
		notice = groups.length ? SEARCH_OFFLINE_NOTICE : SEARCH_OFFLINE_EMPTY_NOTICE;
	else if (noMatches) notice = SEARCH_NO_MATCHES_NOTICE;
	let error: SearchState['error'] = null;
	if (flags.offlineFallback) error = 'SERVER_OFFLINE';
	else if (noMatches) error = 'NO_MATCHES';
	return {
		...input,
		groups,
		resultsByKind: toResultsByKind(groups),
		openedLast,
		...flags,
		suggestion: noMatches && !flags.offlineFallback ? SEARCH_NO_MATCHES_SUGGESTION : null,
		notice,
		error
	};
}
