import type { Manifest } from '../checkUnitProtocol.types';

export type PictureSets = Record<string, string>;

export type Read = (path: string) => string | undefined;

export type Crops = Manifest['crops'];
