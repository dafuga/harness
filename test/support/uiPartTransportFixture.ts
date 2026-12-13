import { createHash } from 'node:crypto';
import type { UiPartTransportInput } from '../../src/commands/development-tooling/factory-command/factoryRunUiPartTransport.types';

export const digestOf = (v: string | Buffer) => createHash('sha256').update(v).digest('hex');
export const transportTarget = 'packages/reports/src/Header.svelte';
export const transportPlanSha256 = 'a'.repeat(64);
export const transportPlanCommit = 'b'.repeat(40);
export const transportHeader = {
	part: 'Header',
	componentName: 'Header',
	content: 'Show actions',
	target: transportTarget,
	path: transportTarget,
	sharedDependencies: [],
	planSha256: transportPlanSha256
};
export const transportFooterPath = 'src/Footer.svelte';
export const transportFooter = {
	...transportHeader,
	part: 'Footer',
	componentName: 'Footer',
	target: transportFooterPath,
	path: transportFooterPath
};
export const transportFiles = [
	{ path: transportFooterPath, content: '<footer data-part="Footer">Help</footer>' },
	{ path: transportTarget, content: '<header data-part="Header">My account</header>' }
];
export const codeFor = (list: typeof transportFiles) => JSON.stringify({ files: list });

export function transportFixture(code = codeFor(transportFiles)): UiPartTransportInput {
	return {
		part: 'Header',
		target: transportTarget,
		planCommit: transportPlanCommit,
		planSha256: transportPlanSha256,
		'prepared-targets': [transportHeader, transportFooter],
		'judge-rows': [transportHeader, transportFooter].map((r) => ({
			...r,
			status: 'pending-review'
		})),
		'ui-part-code': code,
		'module-test-result': { ok: true, passed: true, codeSha256: digestOf(code) }
	};
}

export function withTransportCode(i: UiPartTransportInput, code: string) {
	i['ui-part-code'] = code;
	i['module-test-result'] = { ok: true, passed: true, codeSha256: digestOf(code) };
}

function setProof(i: UiPartTransportInput, patch: Record<string, unknown>) {
	i['module-test-result'] = { ...i['module-test-result'], ...patch };
}
const setFiles = (list: typeof transportFiles) => (i: UiPartTransportInput) =>
	withTransportCode(i, codeFor(list));

export const tamperCases: [string, (i: UiPartTransportInput) => void][] = [
	['code digest', (i) => setProof(i, { codeSha256: 'c'.repeat(64) })],
	['judge row', (i) => void (i['judge-rows'][0] = { ...i['judge-rows'][0], content: 'Altered' })],
	['plan digest', (i) => void (i.planSha256 = 'c'.repeat(64))],
	['commit shape', (i) => void (i.planCommit = 'not-a-commit')],
	[
		'duplicate part',
		(i) => {
			i['prepared-targets'] = [transportHeader, transportHeader];
			i['judge-rows'] = [transportHeader, transportHeader].map((r) => ({
				...r,
				status: 'pending-review'
			}));
		}
	],
	['extra file', setFiles([...transportFiles, { path: 'src/Extra.svelte', content: 'x' }])],
	['missing file', setFiles([transportFiles[0]])],
	['traversal path', setFiles([transportFiles[0], { path: '../Header.svelte', content: 'x' }])],
	[
		'secret in code',
		setFiles([transportFiles[0], { path: transportTarget, content: '<p>META_API_KEY=planted</p>' }])
	],
	['failed module tests', (i) => setProof(i, { passed: false })]
];
