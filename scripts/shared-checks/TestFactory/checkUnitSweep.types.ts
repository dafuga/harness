import type { UnitJob, UnitSelection } from '../checkUnitProtocol.types';

export type SweepOptions = UnitSelection & { workers?: string };

export type Sweep = {
	root: string;
	home: string;
	tree: string;
	jobs: UnitJob[];
	options: SweepOptions;
};
