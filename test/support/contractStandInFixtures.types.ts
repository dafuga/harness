import type { NodeSsrSpec } from '../../scripts/contract-tester/shadowTypes';

/** Loose row data written by hand in a test. */
export type Data = Record<string, unknown>;

/** The stand-in part of a node render row. */
export type Ssr = Partial<NodeSsrSpec>;

/** Repository-relative path of a written fixture file. */
export type FileOf = (name: string) => string;

/** A row's stand-in data that must be refused: the verdict and what the reason must name. */
export interface Refusal {
	ssr: Ssr;
	verdict: string;
	reason: string;
}
