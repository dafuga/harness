// @harness-uid u_42k3qjz7iu
import type { AuditCommandOptions } from './runAudit.types';
import { resolvedContext, validateReport } from '../../workflows/reports-media/analyticsRecord';
import { recordCleanCode } from '../../workflows/agents-providers/recordJevAnalytics';
import { stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fail } from '../../core/development-tooling/errors';
import { auditProject } from '../../audit/development-tooling/audit';
import {
	applyAuditBaseline,
	renderAuditBaseline
} from '../../audit/development-tooling/applyAuditBaseline';
import {
	measureFindings,
	updateAuditBaseline
} from '../../audit/development-tooling/auditBaseline';
import { parseAuditProfile } from '../../audit/development-tooling/profile';
import { renderAudit, renderAuditCoverage } from '../../audit/development-tooling/render';
import {
	cleanCodeExitCode,
	renderCleanCode
} from '../../audit/development-tooling/cleanCodeRender';

export async function runAudit(path: string, options: AuditCommandOptions): Promise<void> {
	const start = Date.now();
	const root = resolve(path);
	if (!(await stat(root)).isDirectory())
		fail(`Audit expects a project directory. Received ${JSON.stringify(path)}.`);
	const context = await resolvedContext(options, root);
	await validateReport(context);
	if (options.updateBaseline) {
		await recordBaseline(root, options);
		return;
	}
	const audited = await auditProject(root, {
		profile: parseAuditProfile(options.profile ?? 'auto'),
		cleanCode: {
			enabled: options.cleanCode,
			gate: options.gate,
			dryRun: options.dryRun,
			refresh: options.refresh
		}
	});
	const result = applyAuditBaseline(root, audited);
	if (result.cleanCode)
		await recordCleanCode(result.cleanCode, context, {
			root,
			durationMs: Date.now() - start
		});
	const text = options.coverage ? renderAuditCoverage(result) : renderAudit(result.findings);
	const semantic = result.cleanCode ? `\n\n${renderCleanCode(result.cleanCode)}` : '';
	const debt = result.baseline ? `\n\n${renderAuditBaseline(result.baseline)}` : '';
	console.log(options.json ? JSON.stringify(result, null, 2) : text + debt + semantic);
	process.exitCode = cleanCodeExitCode(result);
}

async function recordBaseline(root: string, options: AuditCommandOptions): Promise<void> {
	const { findings } = await auditProject(root, {
		profile: parseAuditProfile(options.profile ?? 'auto')
	});
	const count = updateAuditBaseline(root, measureFindings(root, findings));
	console.log(`Recorded ${count} known audit findings. New ones still fail.`);
}

export type { AuditCommandOptions } from './runAudit.types';
