import type { FactoryJsonRecord } from './factoryBuild.types';

function pending(): never {
	throw Object.assign(new Error('E_ACTION_NOT_WIRED'), { code: 'E_ACTION_NOT_WIRED' });
}
export const partsOfFiles = (_root: string, _files: string[]): string[] => pending();
export const landGraphRead = async (_root: string, _request: FactoryJsonRecord) => pending();
export const landRunUnits = async (_root: string, _request: FactoryJsonRecord) => pending();
