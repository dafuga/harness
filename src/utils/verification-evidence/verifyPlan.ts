// @harness-uid u_sp2yvnpnml
import type { ScenarioManifest } from '../../core/development-tooling/unitTypes';
import type { UnitsConfig } from '../../core/development-tooling/unitsConfig';
import { type VerifyConfig } from '../../core/verification-evidence/verifyTypes';

export interface PlannedCheck {
	/** Unique within a run: a test path, or `scenario:test`. */
	id: string;
	scenario?: string;
	/** Short name used in messages. */
	name: string;
	kind: 'unit' | 'integration' | 'e2e';
	runner: ScenarioManifest['tests'][number]['runner'];
	fullOnly?: true;
	target: string;
	/** Directory inside the snapshot the command runs in. */
	cwd: string;
	command: string;
	timeoutMs: number;
	/** Memory reserved for the check, when its scenario declares more than the default. */
	memoryMiB?: number;
}

export interface PlanInput {
	selectedTests: string[];
	/** Scenarios whose checks must run for this revision. */
	scenarios: ScenarioManifest[];
	config: VerifyConfig;
	unitsConfig: UnitsConfig;
	focused?: boolean;
	testTimeoutMs?: number;
}

export { verifyPlan } from '../../workflows/verification-evidence/run-verify/verification-service/verifyPlan';
