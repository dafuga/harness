import type { ProjectPart } from '$reports/lib/projects-sessions/hub-home/ProjectsFactory';

export type PartContractData = NonNullable<ProjectPart['contract']> & {
	reads?: string[];
	saves?: string[];
};
