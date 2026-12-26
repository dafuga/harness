export type Part = { source: string; props: string[]; slots?: string[]; required?: string[] };
export type ViewPermission = 'public' | 'signedIn' | string[];
export type View = {
	permission?: ViewPermission;
	component: string;
	bind?: string | Record<string, string | { field: string; event: string }>;
	props?: Record<string, string>;
	slots?: Record<string, View[]>;
	when?: string;
	each?: { from: string; key: string; group?: string };
};
export type Step = { id: string; use: string; bind: Record<string, string> };
export type Operation = {
	needs: Record<string, string>;
	produces: string;
	run: (args: Record<string, unknown>) => unknown;
};

export type Candidate = Part & {
	name: string;
	tier: string;
	usedBy: string[];
	aliases?: string[];
	types?: Record<string, string>;
	unsupported?: string;
};
export type Intent = Omit<View, 'component' | 'slots'> & {
	role: string;
	region?: 'header' | 'feedback' | 'body' | 'footer';
	slots?: Record<string, Intent[]>;
};

export type Brief = {
	goal: string;
	context?: { app: string; actsFor: string; environment: string };
	outputs?: string[];
	permissions?: { action: string; scope: string }[];
	jobs?: string[];
};
export type FactoryEntry = {
	name: string;
	summary: string;
	context: NonNullable<Brief['context']>;
	permissions: NonNullable<Brief['permissions']>;
	steps: { id: string; summary: string; outputs: string[] }[];
};
export type SearchItem = {
	name: string;
	summary: string;
	file: string;
	outputs: readonly string[];
};
export type Scope = {
	source: 'design' | 'factory' | 'workspace';
	owner: string;
	workspace: string;
};
export type Snapshot<T> =
	| { status: 'loading' | 'refused' | 'unavailable'; data: null }
	| { status: 'offline' | 'ready'; data: T };
export type Principal = {
	actor: string;
	owner: string;
	workspace: string;
	grants: readonly string[];
};

export type FieldInfo = { key: string; label: string; grant: string; write: 'never' };
export type Origin = { fields?: string[]; local?: string };
export type DataPage = { name: string; view: View[]; bindings: Record<string, Origin> };
