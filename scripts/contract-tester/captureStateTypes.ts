// @harness-uid u_7r3rycjnlp
import type { BrowserAction, BrowserRouteMock } from './browserRowTypes';

export type ThemeMode = 'light' | 'dark';

export interface ContractStateEntry {
	id: string;
	props: Record<string, unknown>;
	snippets?: Record<string, string>;
	callbacks?: string[];
	returns?: Record<string, unknown>;
	bindings?: string[];
	path?: string;
	routes?: BrowserRouteMock[];
	actions?: BrowserAction[];
	themes?: ThemeMode[];
}

export interface SkippedStateEntry {
	state: string;
	reason: string;
}

export interface UnitContractInput {
	name?: string;
	type?: string;
	required?: boolean;
	default?: unknown;
	description?: string;
	examples?: unknown[];
}

export interface UnitDoc {
	id?: string;
	owns?: { source?: string[] };
	runtime?: { entry?: string };
	contract?: { inputs?: UnitContractInput[]; themes?: ThemeMode[] };
}
