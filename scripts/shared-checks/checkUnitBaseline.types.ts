import type { Receipt, UnitJob } from './checkUnitProtocol.types';

export type LocalRunner = (root: string, pin: string, jobs: UnitJob[]) => Promise<Receipt[]>;
