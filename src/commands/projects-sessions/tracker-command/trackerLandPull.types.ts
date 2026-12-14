// @harness-uid u_r7qgepnoax
import type {
	LandingRequest,
	LandingDecision
} from '../../../services/projects-sessions/tracker-hub-sync/trackerLandingQueue.types';
import type { trackerLandingGit } from './trackerLandingGit';
export type LandingPort = (request: LandingRequest) => Promise<LandingDecision>;
export type Checkout = { sha: string; branch: string; repo: string };
export type LandingGit = ReturnType<typeof trackerLandingGit>;
export type CommonTicket = { repo: string; id: string; pr: number; ticket: string };
export type LandingTarget = {
	id: string;
	pr: number;
	direct?: boolean;
	attachFactoryReceipt?: (receipt: FactoryLandingReceipt) => Promise<void>;
};
export type FactoryLandingReceipt = {
	base: string;
	head: string;
	tree: string;
	checks: string[];
};
export interface PullSummary {
	baseRefName: string;
	state: string;
	headRefOid: string;
	headRefName: string;
	isDraft: boolean;
	closingIssuesReferences: unknown[];
}
export interface CheckedReceipt {
	mode: 'focused' | 'release';
	checkCount: number;
	tree: string;
	factoryChecks?: string[];
}
