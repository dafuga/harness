import type { SearchItem, FactoryEntry } from './contracts';
export type CatalogFactory = SearchItem &
	Pick<FactoryEntry, 'permissions' | 'context'> & { hasSteps: boolean };
export type CatalogModule = Omit<SearchItem, 'summary'> & { job: string };
export type Embed = (texts: string[]) => ReadonlyMap<string, number[]>;
