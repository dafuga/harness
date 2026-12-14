export type HollowBinding = {
	kind: 'action' | 'field' | 'route';
	component: string;
	prop: string;
	factory: string;
};
