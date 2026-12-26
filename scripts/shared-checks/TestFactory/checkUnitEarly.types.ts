import type { LocalRunner } from '../checkUnitBaseline';
import type { UnitJob } from '../checkUnitProtocol.types';

export type Compare = {
	root: string;
	home: string;
	base: string;
	jobs: UnitJob[];
	targets: ReadonlySet<string>;
	run: LocalRunner;
};
