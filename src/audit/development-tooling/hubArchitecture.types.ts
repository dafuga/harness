import type { AuditFinding } from './types';

export interface HubSources {
	/** Repo-relative path to file text, for every tracked source file the app may import. */
	files: Map<string, string>;
	/** Workspace package name to its folder and export map. */
	packages: Map<string, HubPackage>;
	factoryNames: readonly string[];
}

export interface HubPackage {
	folder: string;
	exports: Record<string, string>;
}

export interface HubAllowList {
	logic: LineLimits;
	ui: LineLimits;
	/** The lists count the Cloudflare Workers, so they may no longer grow for Worker files. */
	workers?: boolean;
	/** Command code outside factories: path to the most lines it may have. */
	commands?: LineLimits;
}

/** Loose file path to the most lines it may have. */
export type LineLimits = Record<string, number>;

export interface HubImport {
	specifier: string;
	typeOnly: boolean;
}

export interface HubArchitectureReport {
	reached: number;
	logic: string[];
	ui: string[];
	commands: Record<string, number>;
}

export interface HubArchitectureCheck extends HubArchitectureReport {
	findings: AuditFinding[];
}
