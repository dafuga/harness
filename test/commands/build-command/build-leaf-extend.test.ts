import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { createTempDirectory } from '../../support/temporary';
import { changeCheckArgv } from '../../../src/commands/development-tooling/build-command/buildChangeCheck';
import { extendExistingPart } from '../../../src/commands/development-tooling/build-command/buildExistingExtend';
import { buildTaskBrief } from '../../../src/commands/development-tooling/build-command/buildTaskBrief';
import { changeCheck } from '../../../src/commands/development-tooling/build-command/change-check/changeCheckEntry';
import type { ChangeVerdict } from '../../../src/commands/development-tooling/build-command/buildChange.types';
import type { BuildPart } from '../../../src/commands/development-tooling/build-command/buildTask.types';
import { layoutFiles, layoutPlanFixture } from './buildLayoutFixture';
import { fakePorts, receiptFixture } from './buildTaskFixture';

const cardFrame = `${layoutFiles}/CardFrame.svelte`;
const testsDir = 'packages/hub/test/components/shared-primitives';
const cardOwnTest = `${testsDir}/card-frame.test.ts`;
const callerTest = 'packages/hub/test/routes/hub-home-page.test.ts';
const cardPageTest = `${testsDir}/card-frame.hub-reminders-page.test.ts`;
const cardDiffers =
	'existing component differs from the design: packages/hub/src/components/shared-primitives/CardFrame.svelte: e42 [style] expected: padding 16px 20px 16px 20px, as the design draws this part (e42); seen: padding 14px 16px 14px 16px';

const after = (argv: string[], flag: string) => argv[argv.indexOf(flag) + 1];

function cardPartFixture(): BuildPart {
	return {
		name: 'Content card frame',
		kind: 'component',
		component: 'CardFrame',
		description: 'A surface card frame with rounded corners and padding.',
		target: cardFrame,
		test: cardOwnTest,
		task: 'build-rw1amkw9k8-card-frame',
		uses: [],
		reused: false,
		existing: {},
		stages: [
			{
				stage: 'tester',
				actor: 'harness part tester',
				result: 'fail',
				detail: cardDiffers,
				costUsd: 0,
				minutes: 0,
				cause: 'differs'
			}
		]
	};
}

describe('extending a leaf shared component (CardFrame padding, rw1amkw9k8)', () => {
	test('extendExistingPart creates an additive edit task with variant brief and --page check', async () => {
		const plan = { ...layoutPlanFixture(), name: 'HubRemindersPage' };
		const fake = fakePorts();
		const ports = {
			...fake.ports,
			testsOf: async (source: string) =>
				source === cardFrame ? [cardOwnTest, callerTest, cardPageTest] : []
		};
		const cardPart = cardPartFixture();
		const build = {
			plan: plan.folder,
			target: 'packages/hub/src/routes/reminders/+page.svelte',
			codeModel: 'claude-sonnet-5-5',
			intelligence: 'medium' as const,
			feature: 'build-rw1amkw9k8',
			worker: 'build-rw1amkw9k8',
			parts: [cardPart]
		};
		const run = {
			receipt: receiptFixture(plan, { exists: () => true }),
			build,
			plan,
			ports,
			stopped: false,
			save: async () => undefined,
			record: async () => false,
			budget: { affordable: () => true }
		};
		expect(await extendExistingPart(run as never, cardPart)).toBe(true);
		expect(cardPart).toMatchObject({
			action: 'edit',
			extended: 'HubRemindersPage',
			test: cardPageTest,
			tests: { existing: [cardOwnTest, callerTest], users: [], added: [cardPageTest] }
		});
		const brief = buildTaskBrief(plan, build, cardPart, {
			landed: {},
			rows: { part: 'Content card frame', rows: [] }
		});
		expect(brief).toContain(
			`Extend the existing shared component CardFrame ("Content card frame") so it also draws the approved HubRemindersPage design.\nEdit this file in place: ${cardFrame}.`
		);
		expect(brief).toContain('examples.HubRemindersPage');
		expect(brief).toMatch(/optional `variant` prop/);
		expect(brief).toContain(cardDiffers);
		expect(brief).toContain(`- ${cardOwnTest}`);
		expect(brief).toContain(`- ${callerTest}`);
		const argv = changeCheckArgv(build, cardPart);
		expect(argv).toContain('--shared');
		expect(after(argv, '--page')).toBe('HubRemindersPage');
	});
});

function cardSource(
	pages: string[],
	props = 'padded = true',
	style = 'padding: 14px 16px;',
	variantRequired = false
) {
	const opt = variantRequired ? '' : '?';
	return [
		'<script module lang="ts">',
		'\texport const example = { padded: true };',
		`\texport const examples = {\n\t\t${pages.join(',\n\t\t')}\n\t};`,
		'</script>',
		'',
		'<script lang="ts">',
		`\tlet { ${props} }: { padded?: boolean; variant${opt}: 'default' | 'roomy' } = $props();`,
		'</script>',
		'',
		`<div class="card" style="${style}"><slot /></div>`,
		''
	].join('\n');
}

const homeExample = 'HubHomePage: { padded: true }';
const remindersExample = "HubRemindersPage: { padded: true, variant: 'roomy' }";

async function runCardCheck(repo: string, base: string, reportName: string, then?: string[]) {
	const report = join(repo, `out/${reportName}.json`);
	const judged: string[] = [];
	const argv = [
		...['--base', base, '--target', cardFrame, '--added', cardPageTest],
		...['--existing', `${cardOwnTest},${callerTest}`, '--report', report],
		...['--shared', '--page', 'HubRemindersPage'],
		...(then ? ['--then', JSON.stringify(then)] : [])
	];
	const code = await changeCheck(argv, repo, (cmd) => (judged.push(cmd.join(' ')), true));
	return { code, judged, verdict: JSON.parse(readFileSync(report, 'utf8')) as ChangeVerdict };
}

describe('changeCheck on CardFrame padding (rw1amkw9k8) additive variant', () => {
	let repo = '';
	let base = '';
	const git = (...args: string[]) =>
		execFileSync('git', args, { cwd: repo, encoding: 'utf8' }).trim();
	const write = (path: string, content: string) => {
		mkdirSync(dirname(join(repo, path)), { recursive: true });
		writeFileSync(join(repo, path), content);
	};

	beforeEach(async () => {
		repo = await createTempDirectory('harness-leaf-extend-');
		git('init', '-q');
		git('config', 'user.name', 'Test');
		git('config', 'user.email', 'test@example.invalid');
		write(cardFrame, cardSource([homeExample]));
		write(cardOwnTest, `// ${cardOwnTest}\n`);
		write(callerTest, `// ${callerTest}\n`);
		git('add', '.');
		git('commit', '-q', '-m', 'chore: CardFrame as HubHomePage built it');
		base = git('rev-parse', 'HEAD');
	});
	afterEach(() => rmSync(repo, { recursive: true, force: true }));

	test('passes an additive variant prop, keeps callers unchanged, and judges both variants', async () => {
		write(
			cardFrame,
			cardSource([homeExample, remindersExample], "padded = true, variant = 'default'", 'padding: var(--pad);')
		);
		write(cardPageTest, '// asserts roomy padding 16px 20px\n');
		const { code, judged, verdict } = await runCardCheck(repo, base, 'pass', ['bun', 'run', 'partTesterCheck']);
		expect(code).toBe(0);
		expect(verdict.ran.map((r) => `${r.group} ${r.file} ${r.result}`)).toEqual([
			`existing ${cardOwnTest} pass`,
			`existing ${callerTest} pass`,
			`added ${cardPageTest} pass`
		]);
		expect(judged).toContain('bun run partTesterCheck');
	});

	test('refuses changing an earlier caller example or making a new prop required', async () => {
		write(cardFrame, cardSource([homeExample.replace('true', 'false'), remindersExample]));
		const frozen = await runCardCheck(repo, base, 'frozen');
		expect(frozen.code).toBe(1);
		expect(frozen.verdict).toMatchObject({ cause: 'frozen' });

		write(cardFrame, cardSource([homeExample, remindersExample], 'padded = true, variant', 'padding: 14px 16px;', true));
		const compat = await runCardCheck(repo, base, 'compat');
		expect(compat.code).toBe(1);
		expect(compat.verdict).toMatchObject({ cause: 'compat' });
	});
});
