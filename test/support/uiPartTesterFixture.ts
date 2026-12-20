import { createHash } from 'node:crypto';

export const target = 'packages/reports/src/Header.svelte';
export const planSha256 = 'a'.repeat(64);
const section = { part: 'Header', componentName: 'Header', content: 'Show account actions' };
export const header = { ...section, target, path: target, sharedDependencies: [], planSha256 };
export const path = 'src/Footer.svelte';
export const footer = { ...header, part: 'Footer', componentName: 'Footer', target: path, path };
export const markup = '<footer data-part="Footer">Help</footer>';
const footerMarkup =
	`<script lang="ts">let {label='Help'}:{label:string}=$props();</script>` + markup;
export const files = [
	{ path, content: footerMarkup },
	{ path: target, content: '<header data-part="Header">My account</header>' }
];
export const digest = (text: string | Buffer) => createHash('sha256').update(text).digest('hex');
export function request(code = JSON.stringify({ files }, null, 2), prepared = [header, footer]) {
	return {
		part: header.part,
		target,
		planSha256,
		'prepared-targets': prepared,
		'judge-rows': prepared.map((row) => ({ ...row, status: 'pending-review' })),
		'ui-part-code': code,
		'module-test-result': { ok: true, passed: true, codeSha256: digest(code) }
	};
}
export const seen = { part: 'Header', visible: true, meaningful: true, fits: true };
export const failure = { code: 'PART_REVIEW_FAILED' };
export const fullModuleResult = (code: string) => ({
	factory: 'ModuleUnitTestFactory',
	status: 'passed',
	passed: true,
	ok: true,
	costUsd: 0,
	paidCalls: 0,
	modes: ['mock'],
	codeSha256: digest(code),
	planSha256,
	paths: [target, path],
	parts: ['Header', 'Footer']
});
export function boundBag(planCommit: string) {
	const input = request();
	return { ...input, planCommit, 'module-test-result': fullModuleResult(input['ui-part-code']) };
}
