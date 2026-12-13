import { test, expect } from 'vitest';
import { dirname, join } from 'node:path';
import { mkdirSync, writeFileSync } from 'node:fs';
import { withTempRepo } from './support/temporary';
import { proposeUiWiring } from '../src/commands/development-tooling/factory-command/uiWiringPropose';
import { planUi, uiStates } from '../src/commands/development-tooling/factory-command/uiWiringPlan';

function write(root: string, file: string, content: string) {
	const full = join(root, file);
	mkdirSync(dirname(full), { recursive: true });
	writeFileSync(full, content);
}

function writeFactory(
	root: string,
	name: string,
	step: { id: string; inputs: string[]; outputs: string[] },
	fnName: string
) {
	write(root, `designs/factories/${name}/factory.json`, JSON.stringify({ name, steps: [step] }));
	write(
		root,
		`output/built-factories/${name}/steps/${step.id}/${step.id}.ts`,
		`export async function ${fnName}(){return {}}`
	);
}

test('planUi corrects unambiguous wrong port to canonical declared port for same step and direction while keeping prop', () =>
	withTempRepo(({ root }) => {
		writeFactory(
			root,
			'HubPagesShellFactory',
			{ id: 'handle-account', inputs: ['accountRequest'], outputs: ['accountResponse'] },
			'executeHandleAccount'
		);
		const dom = [{ tag: 'button', selector: 'button#account-btn.acct-btn', label: 'Account' }];
		const input = { kind: 'component', 'target name': 'HubPagesShell', domElements: dom };
		const fromProposal = planUi(root, 'HubPagesShell', dom, proposeUiWiring(root, input));
		expect(fromProposal.issues).toEqual([]);
		expect(fromProposal.bindings[0]).toMatchObject({
			factory: 'HubPagesShellFactory',
			step: 'handle-account',
			port: 'accountRequest',
			prop: 'account'
		});

		const states = uiStates.map((name) => ({ name, when: `when ${name}`, shows: `show ${name}` }));
		const direct = planUi(root, 'HubPagesShell', dom, {
			bindings: [
				{
					kind: 'action',
					selector: 'button#account-btn.acct-btn',
					label: 'Account',
					component: 'src/components/HubPagesShell.svelte',
					prop: 'account',
					factory: 'HubPagesShellFactory',
					step: 'handle-account',
					port: 'account'
				}
			],
			states
		});
		expect(direct.issues).toEqual([]);
		expect(direct.bindings[0]).toMatchObject({
			factory: 'HubPagesShellFactory',
			step: 'handle-account',
			port: 'accountRequest',
			prop: 'account'
		});
	}));

test('planUi refuses to guess unrelated, ambiguous, or destructive port corrections', () =>
	withTempRepo(({ root }) => {
		const dom = [{ tag: 'button', selector: 'button#account-btn.acct-btn', label: 'Account' }];
		const states = uiStates.map((name) => ({ name, when: `when ${name}`, shows: `show ${name}` }));
		const makeInput = (port: string) => ({
			bindings: [
				{
					kind: 'action',
					selector: 'button#account-btn.acct-btn',
					label: 'Account',
					component: 'src/components/HubPagesShell.svelte',
					prop: 'account',
					factory: 'HubPagesShellFactory',
					step: 'handle-account',
					port
				}
			],
			states
		});

		writeFactory(
			root,
			'HubPagesShellFactory',
			{
				id: 'handle-account',
				inputs: ['accountRequest', 'accountInput'],
				outputs: ['accountResponse']
			},
			'executeHandleAccount'
		);
		const ambiguous = planUi(root, 'HubPagesShell', dom, makeInput('account'));
		expect(ambiguous.bindings).toHaveLength(0);
		expect(ambiguous.issues.join(' ')).toContain(
			'Unverified action Account → HubPagesShellFactory / handle-account / account'
		);

		const unrelated = planUi(root, 'HubPagesShell', dom, makeInput('otherPort'));
		expect(unrelated.bindings).toHaveLength(0);
		expect(unrelated.issues.join(' ')).toContain(
			'Unverified action Account → HubPagesShellFactory / handle-account / otherPort'
		);

		writeFactory(
			root,
			'HubPagesShellFactory',
			{ id: 'handle-account', inputs: ['deleteAccountRequest'], outputs: ['accountResponse'] },
			'executeHandleAccount'
		);
		const destructive = planUi(root, 'HubPagesShell', dom, makeInput('deleteAccount'));
		expect(destructive.bindings).toHaveLength(0);
		expect(destructive.issues.join(' ')).toContain(
			'Destructive step HubPagesShellFactory.handle-account'
		);
	}));
