import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { artboard, seedApproval, seedArtboard } from './build-plan-fixture';
import { runHarness } from './cli';

export const changeText = 'Rename the second panel';
/** What the earlier approved design drew differently: the second panel's text and the button sheet. */
const earlier = [
	['Example.html', '>Two</p>', '>2</p>'],
	['ButtonStates.html', '<button>Send</button>', '<button>Go</button>']
];
const id = (name: string) => 'component.' + name;
function unit(
	name: string,
	title: string,
	source: string,
	extra: { inputs?: unknown[]; uses?: string[]; scenarios?: string[]; text?: string } = {}
) {
	return {
		schemaVersion: 1,
		id: id(name),
		kind: 'component',
		title,
		responsibility: extra.text ?? 'Shows the ' + title + ' part.',
		responsibilityOrigin: 'declared',
		status: 'active',
		owns: { source: [source], symbols: [] },
		contract: { origin: 'declared', inputs: extra.inputs ?? [], outputs: [], errors: [] },
		dependencies: (extra.uses ?? []).map((u) => ({
			unit: id(u),
			via: 'import',
			origin: 'derived'
		})),
		runtime: { kind: 'module', entry: source, targets: [{ kind: 'module', entry: source }] },
		scenarios: extra.scenarios ?? [],
		budgets: { size: 'frozen', complexity: 'frozen', performance: [] }
	};
}
export const pageSource = 'src/routes/example/+page.svelte';
const owned = ['message-actions', 'first-panel', 'second-panel', 'draft-summary', 'old-banner'];
/** The page as already built: five parts of its own, one of them gone from the new design, and two shared units. */
const units = [
	// A built page is a route file whose unit carries the route, not the page name.
	{
		...unit('example', '/example', pageSource, { uses: [...owned, 'action-button', 'page-title'] }),
		id: 'page.example',
		kind: 'page'
	},
	unit('message-actions', 'Message actions', 'src/routes/example/MessageActions.svelte'),
	unit('first-panel', 'First panel', 'src/routes/example/FirstPanel.svelte'),
	unit('second-panel', 'Second panel', 'src/routes/example/SecondPanel.svelte'),
	unit('draft-summary', 'Draft summary', 'src/routes/example/DraftSummary.svelte', {
		text: 'Counts the drafts that wait to be sent.'
	}),
	unit('old-banner', 'Old banner', 'src/routes/example/OldBanner.svelte'),
	unit('action-button', 'Action button', 'src/components/ActionButton.svelte', {
		inputs: [
			{ name: 'label', type: 'string', required: true },
			{ name: 'tone', type: "'plain' | 'strong'", required: false, default: 'plain' }
		]
	}),
	unit('page-title', 'Page title', 'src/components/PageTitle.svelte'),
	unit('other-page', 'OtherPage', 'src/routes/OtherPage.svelte', {
		uses: ['action-button'],
		scenarios: ['other-page']
	})
];
/** Answers the fourth plan step for the pretend model: which existing unit each part is, and how a shared unit may change. */
const moreSteps = `export default async function(prompt,model){
 if(!prompt.startsWith('Step 4.')||!prompt.includes('${changeText}'))process.exit(4);
 const line=key=>JSON.parse(prompt.split('\\n').find(s=>s.startsWith(key)).slice(key.length));
 const parts=line('Parts: '),units=line('Units: ');
 if(!units.some(u=>u.title==='Old banner')||!units.some(u=>u.title==='Action button'&&u.inputs.includes('label')))process.exit(4);
 const rename=await Bun.file(import.meta.dir+'/rename-prop').exists();
 const plain=p=>({part:p.name,unit:p.unit,fits:true,form:'unchanged',statement:'',edits:[],variant:''});
 const button=p=>rename&&model.includes('haiku')
  ?{...plain(p),form:'optional-prop',statement:'Call the label text.',edits:[{op:'rename',field:'inputs',name:'label',to:'text'}]}
  :rename?{...plain(p),form:'incompatible',statement:'A count needs another label.',variant:'Count button'}
  :{...plain(p),form:'optional-prop',statement:'Add an optional count; without it the button looks as today.',edits:[{op:'add',field:'inputs',name:'count',type:'number',required:false}]};
 return{fits:parts.map(p=>p.name==='Send button'?button(p):p.name==='Drafts heading'
  ?{...plain(p),unit:'Draft summary',fits:false,statement:'The unit counts drafts; the part is a plain heading.'}:plain(p))};
}`;
async function seedUnits(root: string) {
	for (const folder of ['units', 'scenarios'])
		await mkdir(join(root, 'specification', folder), { recursive: true });
	for (const u of units)
		await writeFile(join(root, 'specification/units', u.id + '.json'), JSON.stringify(u, null, 2));
	// Only the page's route test says which file is ExamplePage.
	await mkdir(join(root, 'test/routes'), { recursive: true });
	await writeFile(
		join(root, 'test/routes/example-page.test.ts'),
		"import ExamplePage from '../../src/routes/example/+page.svelte';\n"
	);
	for (const page of ['other-page'])
		await writeFile(
			join(root, 'specification/scenarios', page + '.json'),
			JSON.stringify({
				id: page,
				units: [id(page)],
				tests: [
					{
						id: page,
						kind: 'e2e',
						runner: 'playwright',
						target: 'test/routes/' + page + '.test.ts'
					}
				]
			})
		);
}
/**
 * An existing page whose approved design was changed: the earlier design is one commit, the new one
 * the next, and the saved design names the earlier revision the way an approved change records it.
 */
export async function seedChangedPage(root: string, git: (...args: string[]) => string) {
	await seedArtboard(root);
	for (const [file, from, to] of earlier) {
		const path = join(root, 'designs/example', file);
		await writeFile(path, (await readFile(path, 'utf8')).replace(from, to));
	}
	git('add', '.');
	git('commit', '-qm', 'earlier design');
	const previous = git('rev-parse', 'HEAD');
	await seedArtboard(root);
	git('add', '.');
	git('commit', '-qm', 'changed design');
	const env = await seedApproval(
		root,
		git('rev-parse', 'HEAD'),
		git('rev-parse', 'HEAD:' + artboard)
	);
	git('add', 'specification');
	git('commit', '-qm', 'approved design request');
	await runHarness(['design', 'page', 'ExamplePage'], root, true, env);
	await rm(join(root, 'specification'), { recursive: true });
	const manifest = join(root, 'designs/pages/ExamplePage.json');
	const saved = JSON.parse(await readFile(manifest, 'utf8'));
	const lineage = [{ revision: previous, approvalItem: 'fixture', change: changeText }];
	await writeFile(manifest, JSON.stringify({ ...saved, change: changeText, previous: lineage }));
	await seedUnits(root);
	await writeFile(join(root, 'fixture-bin/more-steps.js'), moreSteps);
	git('add', 'designs', 'specification', 'test');
	git('commit', '-qm', 'existing page code and its changed design');
	return { env, previous };
}
