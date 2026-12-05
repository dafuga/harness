import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { createTempDirectory } from '../../support/temporary';
import { changeCheckArgv } from '../../../src/commands/development-tooling/build-command/buildChangeCheck';
import {
	extendExistingPart,
	extendTest
} from '../../../src/commands/development-tooling/build-command/buildExistingExtend';
import { buildTaskBrief } from '../../../src/commands/development-tooling/build-command/buildTaskBrief';
import { changeCheck } from '../../../src/commands/development-tooling/build-command/change-check/changeCheckEntry';
import { judgePart } from '../../../src/commands/development-tooling/build-command/part-tester/judgePart';
import type { PartTools } from '../../../src/commands/development-tooling/build-command/part-tester/partTester.types';
import type { ChangeVerdict } from '../../../src/commands/development-tooling/build-command/buildChange.types';
import type { BuildPart } from '../../../src/commands/development-tooling/build-command/buildTask.types';
import { layoutFiles, layoutPlanFixture } from './buildLayoutFixture';
import { fakePorts, receiptFixture } from './buildTaskFixture';

const cardFrame = `${layoutFiles}/CardFrame.svelte`;
const testsDir = 'packages/hub/test/components/shared-primitives';
const cardOwnTest = `${testsDir}/card-frame.test.ts`;
const callerTest = 'packages/hub/test/routes/hub-home-page.test.ts';
const crossPkgTest = 'packages/desktop/test/components/card-consumer.test.ts';
const cliTest = 'test/commands/build-command/part-card.e2e.test.ts';
const cardPageTest = `${testsDir}/card-frame.hub-reminders-page.test.ts`;
const cardDiffers =
	'existing component differs from the design: packages/hub/src/components/shared-primitives/CardFrame.svelte: e42 [style] expected: padding 16px 20px 16px 20px, as the design draws this part (e42); seen: padding 14px 16px 14px 16px';

const after = (argv: string[], flag: string) => argv[argv.indexOf(flag) + 1];

function cardPartFixture(): BuildPart {
	return {
		...{ name: 'Content card frame', kind: 'component', component: 'CardFrame' },
		...{ description: 'A surface card frame with rounded corners and padding.', target: cardFrame },
		...{ test: cardOwnTest, task: 'build-rw1amkw9k8-card-frame', uses: [], reused: false, existing: {} },
		stages: [{
			...{ stage: 'tester', actor: 'harness part tester', result: 'fail', detail: cardDiffers },
			...{ costUsd: 0, minutes: 0, cause: 'differs' }
		}]
	};
}

describe('extending a leaf shared component (CardFrame padding, rw1amkw9k8)', () => {
	test('extendExistingPart creates an additive edit task with variant brief and --page check', async () => {
		const plan = { ...layoutPlanFixture(), name: 'HubRemindersPage' };
		const fake = fakePorts();
		const ports = {
			...fake.ports,
			testsOf: async (source: string) =>
				source === cardFrame ? [cardOwnTest, callerTest, crossPkgTest, cliTest, cardPageTest] : []
		};
		const cardPart = cardPartFixture();
		const build = {
			...{ plan: plan.folder, target: 'packages/hub/src/routes/reminders/+page.svelte' },
			...{ codeModel: 'claude-sonnet-5-5', intelligence: 'medium' as const, base: 'base-before-fetch' },
			...{ feature: 'build-rw1amkw9k8', worker: 'build-rw1amkw9k8', parts: [cardPart] }
		};
		const run = {
			...{ receipt: receiptFixture(plan, { exists: () => true }), build, plan, ports, stopped: false },
			...{ save: async () => undefined, record: async () => false, budget: { affordable: () => true } }
		};
		expect(await extendExistingPart(run as never, cardPart)).toBe(true);
		expect(cardPart).toMatchObject({
			action: 'edit',
			extended: 'HubRemindersPage',
			test: cardPageTest,
			tests: { existing: [cardOwnTest, callerTest], users: [crossPkgTest], added: [cardPageTest] }
		});
		expect(extendTest(`${testsDir}/card-frame.spec.ts`, 'HubRemindersPage')).toBe(
			`${testsDir}/card-frame.hub-reminders-page.spec.ts`
		);
		expect(extendTest(cardPageTest, 'HubRemindersPage')).toBe(cardPageTest);
		const brief = buildTaskBrief(plan, build, cardPart, {
			landed: {},
			rows: { part: 'Content card frame', rows: [] }
		});
		expect(brief).toContain(
			`Extend the existing shared component CardFrame ("Content card frame") so it also draws the approved HubRemindersPage design.\nEdit this file in place: ${cardFrame}.`
		);
		expect(brief).toContain('examples.HubRemindersPage');
		expect(brief).toMatch(/optional prop named for its axis/);
		expect(brief).toContain(cardDiffers);
		expect(brief).toContain(`- ${cardOwnTest}`);
		expect(brief).toContain(`- ${callerTest}`);
		expect(brief).toContain(`- ${crossPkgTest}`);
		const argv = changeCheckArgv(build, cardPart);
		expect(argv).toContain('--shared');
		expect(after(argv, '--page')).toBe('HubRemindersPage');
		expect(after(argv, '--base')).toBe(cardPart.registered);
		expect(after(argv, '--users')).toBe(crossPkgTest);
	});
});

function cardSource(pages: string[], props = 'padded = true', style = 'padding: 14px 16px;', req = false) {
	return [
		'<script module lang="ts">',
		'\texport const example = { padded: true };',
		`\texport const examples = { ${pages.join(', ')} };`,
		'</script>',
		`<script lang="ts">\n\tlet { ${props} }: { padded?: boolean; variant${req ? '' : '?'}: 'default' | 'roomy' } = $props();\n</script>`,
		`<div class="card" style="${style}"><slot /></div>`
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

async function judgeVariant(pageName: string, paddingFor: (variant?: string) => number[]) {
	const box = { x: 0, y: 0, width: 200, height: 80 };
	const rows = { part: 'Content card frame', box, rows: [], style: { id: 'e42', width: 200, height: 80, padding: pageName === 'HubRemindersPage' ? [16, 20, 16, 20] : [14, 16, 14, 16] } };
	const examples = { HubRemindersPage: { padded: true, variant: 'roomy' } };
	const renderer = {
		project: { root: '.', styles: [], html: '' },
		part: async () => ({ example: { padded: true }, examples, html: (props: { variant?: string }) => ({ head: '', body: `v=${props.variant ?? 'default'}` }) }),
		snippet: (html: string) => html,
		styles: async () => ''
	};
	const page = {
		look: async (look: { html: string; values: string[] }) => ({
			rows: [],
			values: look.values.map(() => 'text'),
			built: [0, 0, 200, 80],
			root: { width: 200, height: 80, padding: paddingFor(/v=(\w+)/.exec(look.html)?.[1]) },
			texts: []
		})
	};
	const input = { repo: '.', kind: 'component', target: cardFrame, rows, out: '.', stem: 'part', picture: { crop: '/no/crop.png', must: false }, pageName };
	return judgePart(input as never, { renderer, page } as unknown as PartTools);
}

describe('changeCheck and mock judging on CardFrame padding (rw1amkw9k8)', () => {
	let repo = '';
	let base = '';
	const git = (...args: string[]) => execFileSync('git', args, { cwd: repo, encoding: 'utf8' }).trim();
	const write = (path: string, content: string) => {
		mkdirSync(dirname(join(repo, path)), { recursive: true });
		writeFileSync(join(repo, path), content);
	};

	beforeEach(async () => {
		repo = await createTempDirectory('harness-leaf-extend-');
		git('init', '-q');
		git('config', 'user.name', 'Test');
		git('config', 'user.email', 'test@example.invalid');
		write(cardOwnTest, `// ${cardOwnTest}\n`);
		write(callerTest, `// ${callerTest}\n`);
		git('add', '.');
		git('commit', '-q', '-m', 'chore: base before CardFrame was fetched');
		write(cardFrame, cardSource([homeExample]));
		git('add', '.');
		git('commit', '-q', '-m', 'chore: CardFrame fetched and registered');
		base = git('rev-parse', 'HEAD');
	});
	afterEach(() => rmSync(repo, { recursive: true, force: true }));

	test('passes an additive variant prop, keeps callers unchanged, and judges both variants', async () => {
		write(cardFrame, cardSource([homeExample, remindersExample], "padded = true, variant = 'default'", 'padding: var(--pad);'));
		write(cardPageTest, '// asserts roomy padding 16px 20px\n');
		const { code, judged, verdict } = await runCardCheck(repo, base, 'pass', ['bun', 'run', 'partTesterCheck']);
		expect(code).toBe(0);
		expect(verdict.ran.map((r) => `${r.group} ${r.file} ${r.result}`)).toEqual([
			`existing ${cardOwnTest} pass`,
			`existing ${callerTest} pass`,
			`added ${cardPageTest} pass`
		]);
		expect(judged).toContain('bun run partTesterCheck');

		const pad = (v?: string) => (v === 'roomy' ? [16, 20, 16, 20] : [14, 16, 14, 16]);
		expect((await judgeVariant('HubHomePage', pad)).verdict).toBe('pass');
		expect((await judgeVariant('HubRemindersPage', pad)).verdict).toBe('pass');
		const broken = await judgeVariant('HubHomePage', () => [16, 20, 16, 20]);
		expect(broken.verdict).toBe('fail');
		expect(broken.failures[0].expected).toContain('padding 14px 16px 14px 16px');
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
