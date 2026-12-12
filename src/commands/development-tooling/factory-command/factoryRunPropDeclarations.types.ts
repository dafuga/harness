import type { uiTypeMembers } from './factoryUiProps';

export type PropFields = ReturnType<typeof uiTypeMembers>;
export interface PropTarget {
	path: string;
	props: PropFields;
	typeShapes?: ({ name: string; values: string[] } | { name: string; fields: PropFields })[];
}
