import type { ProjectPart } from './ProjectsFactory.types';

export interface ProjectPartGroup {
	id: string;
	title: string;
	parts: ProjectPart[];
	workCount: number;
}
