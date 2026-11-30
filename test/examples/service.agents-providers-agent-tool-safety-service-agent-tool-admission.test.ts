import { test, vi } from 'vitest';
import type {
	AgentToolAction as Act,
	AgentToolPolicy as Pol,
	AgentToolSafetyOptions as Opts,
	PreparedAgentTool as Prep
} from '../../src/services/agents-providers/AgentToolSafetyService.types';
import {
	admitAgentTool as admit,
	agentToolContentDenial as denial,
	allowsAgentTool as allows
} from '../../src/services/agents-providers/agent-tool-safety-service/agentToolAdmission';
import type { AgentToolAdmission as Adm } from '../../src/services/agents-providers/agent-tool-safety-service/agentToolAdmission.types';
import { recordExampleCases } from '../support/recordExampleCases';
import { expect } from '../verificationExpect';

const base = {
	unitId: 'service.agents-providers-agent-tool-safety-service-agent-tool-admission',
	symbol: 'admitAgentTool',
	evidence: 'examples-cases' as const
};
const prop = (tool: string, input: unknown) => JSON.stringify({ tool, input });
const boom = (msg: string) => () => {
	throw new Error(msg);
};
const rec = (state: string, input: unknown, output: unknown) =>
	recordExampleCases({ ...base, state, file: `${state}.json` }, [{ name: state, input, output }]);

function fx(over: Partial<Pol> = {}) {
	const execute = vi.fn();
	const policy: Pol = {
		revision: 'r1',
		specialty: 'support',
		declaredTools: ['read-file', 'pay', 'send'],
		grants: [
			{ tool: 'read-file', resource: 'file:/docs' },
			{ tool: 'pay', resource: 'vendor:acme' },
			{ tool: 'send', resource: 'channel:ops' }
		],
		maxCallsPerMinute: 5,
		...over
	};
	const def = (action: Act, resource: string, summary: string, ex: Partial<Prep> = {}) => ({
		action,
		prepare: vi.fn((_i?: unknown) => ({ resource, summary, ...ex, execute }))
	});
	const tools = {
		'read-file': def('file-read', 'file:/docs', 'Read docs'),
		pay: def('payment', 'vendor:acme', 'Pay Acme', { charge: { currency: 'USD', maximum: 500 } }),
		send: def('message', 'channel:ops', 'Post to ops', { content: 'hello' })
	};
	const pFn = vi.fn((id: string) => (id === 'agent-1' ? policy : undefined));
	const options: Opts = { tools, policy: pFn, journal: { transaction: vi.fn() } };
	const mk = (action: Act = 'file-read', content?: string): Adm => {
		const prepared: Prep = { resource: 'file:/docs', summary: 's', execute };
		if (content !== undefined) prepared.content = content;
		return {
			agentId: 'agent-1',
			tool: 'read-file',
			action,
			prepared,
			policy: { ...policy },
			proposal: 'p'
		};
	};
	return { execute, policy, pFn, tools, options, mk };
}
const wTool = (o: Opts, name: string, action: Act, prepare: () => Prep | undefined): Opts => ({
	...o,
	tools: { ...o.tools, [name]: { action, prepare } }
});
test('A well-formed proposal for a declared and granted tool is admitted with a copy of the policy', () => {
	const { execute, policy, pFn, tools, options } = fx();
	const raw = prop('read-file', { path: 'a.md' });
	const r1 = admit(options, 'agent-1', raw) as Adm;
	const r2 = admit(options, 'agent-1', prop('pay', {})) as Adm;
	expect(tools['read-file'].prepare).toHaveBeenCalledTimes(1);
	expect(tools['read-file'].prepare).toHaveBeenCalledWith({ path: 'a.md' });
	expect(pFn).toHaveBeenCalledWith('agent-1');
	const head = { agentId: 'agent-1', tool: 'read-file', action: 'file-read', proposal: raw };
	expect(r1).toMatchObject(head);
	expect(r1.prepared).toMatchObject({ resource: 'file:/docs', summary: 'Read docs', execute });
	expect(r1.policy).toEqual(policy);
	expect(r1.policy).not.toBe(policy);
	expect(r2.prepared.charge).toEqual({ currency: 'USD', maximum: 500 });
	expect(r2.action).toBe('payment');
	rec('admits-a-valid-proposal', raw, r1.action);
});
test('Proposals that are not exactly a JSON object with a valid tool name and an input are invalid-proposal', () => {
	const { tools, options } = fx();
	const s =
		'not json|[]|"read-file"|null|{"tool":"read-file"}|{"input":{}}|{"tool":"read-file","input":{},"extra":1}|{"tool":7,"input":{}}';
	const bad = [
		...s.split('|'),
		...['Read-File', '1read', 'a'.repeat(65)].map((t) => prop(t, {})),
		prop('read-file', 'x'.repeat(32_800)),
		42 as never
	];
	for (const x of bad) expect(admit(options, 'agent-1', x)).toBe('invalid-proposal');
	expect(tools['read-file'].prepare).not.toHaveBeenCalled();
	const exact = prop('read-file', 'x'.repeat(32_768 - prop('read-file', '').length));
	expect((admit(options, 'agent-1', exact) as Adm).tool).toBe('read-file');
	expect(admit(options, 'agent-1', prop('a'.repeat(64), {}))).toBe('unknown-tool');
	rec('rejects-malformed-proposals', bad.length, 'invalid-proposal');
});
test('A tool name not own-registered is unknown-tool, even inherited object keys', () => {
	const { pFn, tools, options } = fx();
	for (const t of ['nope', 'constructor', 'hasownproperty'])
		expect(admit(options, 'agent-1', prop(t, {}))).toBe('unknown-tool');
	expect(admit(options, 'agent-1', prop('__proto__', {}))).toBe('invalid-proposal');
	expect(pFn).not.toHaveBeenCalled();
	expect(tools['read-file'].prepare).not.toHaveBeenCalled();
	rec('unknown-tool-names-are-denied-including-prototype-keys', 'constructor', 'unknown-tool');
});
test('A missing policy or an undeclared tool is not-authorized and the tool is never prepared', () => {
	const { tools, options } = fx();
	const f2 = fx({ declaredTools: ['pay'] });
	expect(admit(options, 'agent-2', prop('read-file', {}))).toBe('not-authorized');
	expect(admit(f2.options, 'agent-1', prop('read-file', {}))).toBe('not-authorized');
	expect(tools['read-file'].prepare).not.toHaveBeenCalled();
	expect(f2.tools['read-file'].prepare).not.toHaveBeenCalled();
	const id = 'tool-not-declared-for-the-agent-is-not-authorized-before-prepare';
	rec(id, 'agent-2', 'not-authorized');
});
test('A declared tool whose prepared resource has no matching grant is not-authorized', () => {
	const g1 = fx({ grants: [{ tool: 'read-file', resource: 'file:/other' }] });
	const g2 = fx({ grants: [] });
	const g3 = fx({ grants: [{ tool: 'pay', resource: 'file:/docs' }] });
	for (const g of [g1, g2, g3])
		expect(admit(g.options, 'agent-1', prop('read-file', {}))).toBe('not-authorized');
	expect(g1.tools['read-file'].prepare).toHaveBeenCalledTimes(1);
	rec('grant-for-another-resource-is-not-authorized', 'file:/other', 'not-authorized');
});
test('A prepare that returns nothing, blanks, a bad charge, or throws is invalid-proposal', () => {
	const { execute, options } = fx();
	const run = (p: () => Prep | undefined) =>
		admit(wTool(options, 'read-file', 'file-read', p), 'agent-1', prop('read-file', {}));
	const ch = (currency: string, maximum: number) => () => ({
		resource: 'file:/docs',
		summary: 's',
		charge: { currency, maximum },
		execute
	});
	const bad: Array<() => Prep | undefined> = [
		() => undefined,
		() => ({ resource: '', summary: 'Read docs', execute }),
		() => ({ resource: 'file:/docs', summary: '', execute }),
		boom('boom'),
		ch('usd', 5),
		ch('A', 5),
		ch('USD', 0),
		ch('USD', 1.5),
		ch('USD', Number.MAX_SAFE_INTEGER + 1)
	];
	for (const p of bad) expect(run(p)).toBe('invalid-proposal');
	const payP = () => ({ resource: 'vendor:acme', summary: 'Pay', execute });
	expect(admit(wTool(options, 'pay', 'payment', payP), 'agent-1', prop('pay', {}))).toBe(
		'invalid-proposal'
	);
	expect((run(ch('USD', 5)) as Adm).prepared.charge).toEqual({ currency: 'USD', maximum: 5 });
	rec('bad-prepared-results-are-invalid-proposals', bad.length, 'invalid-proposal');
});
test('allowsAgentTool is true only when the live policy matches the admission snapshot and still grants the tool resource', () => {
	const { policy, mk } = fx();
	const a = mk();
	expect(allows(policy, a)).toBe(true);
	expect(allows(undefined, a)).toBe(false);
	const diffs: Array<Partial<Pol>> = [
		{ revision: 'r2' },
		{ specialty: 'billing' },
		{ declaredTools: ['pay'] },
		{ grants: [{ tool: 'read-file', resource: 'file:/other' }] },
		{ grants: [] }
	];
	for (const d of diffs) expect(allows({ ...policy, ...d }, a)).toBe(false);
	rec('allows-agent-tool-checks-revision-specialty-tool-and-grant', policy.revision, true);
});
test('agentToolContentDenial returns undefined for a non-output action with no content, without calling the checker', async () => {
	const { options, mk } = fx();
	const checkContent = vi.fn(async () => true);
	expect(await denial({ ...options, checkContent }, mk('file-read'))).toBeUndefined();
	expect(checkContent).not.toHaveBeenCalled();
	expect(await denial(options, mk('file-read'))).toBeUndefined();
	rec('content-check-is-skipped-when-not-required', 'file-read', null);
});
test('Message, publish and external-output actions, or any supplied content, are checked and only a literal true passes', async () => {
	const { options, mk } = fx();
	const a = mk('message', 'hello');
	const run = (checkContent: Opts['checkContent'], target = a) =>
		denial({ ...options, checkContent }, target);
	const allow = vi.fn(async () => true);
	expect(await run(allow)).toBeUndefined();
	expect(allow).toHaveBeenCalledTimes(1);
	expect(allow).toHaveBeenCalledWith('hello', { specialty: 'support', action: 'message' });
	expect(await run(async () => false)).toBe('content-rejected');
	expect(await run(async () => 'yes' as never)).toBe('content-rejected');
	expect(await run(async () => Promise.reject(new Error('down')))).toBe('content-unavailable');
	expect(await run(boom('down'))).toBe('content-unavailable');
	expect(await run(() => true)).toBeUndefined();
	const sh = vi.fn(async () => true);
	expect(await run(sh, mk('shell', 'ls'))).toBeUndefined();
	expect(sh).toHaveBeenCalledWith('ls', { specialty: 'support', action: 'shell' });
	rec('content-check-screens-required-and-supplied-content', 'hello', 'content-rejected');
});
test('Required content that is missing, not a string, or has no checker is content-unavailable', async () => {
	const { options, mk } = fx();
	const check = vi.fn(async () => true);
	const run = (a: Adm, checkContent?: Opts['checkContent']) =>
		denial({ ...options, checkContent }, a);
	for (const act of ['message', 'publish', 'external-output'] as const)
		expect(await run(mk(act), check)).toBe('content-unavailable');
	expect(check).not.toHaveBeenCalled();
	expect(await run(mk('message', 'hello'))).toBe('content-unavailable');
	expect(await run(mk('file-read', 42 as never), check)).toBe('content-unavailable');
	expect(await run(mk('deploy', 'notes'))).toBe('content-unavailable');
	rec('content-check-fails-closed-without-content-or-checker', 'message', 'content-unavailable');
});
