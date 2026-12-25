// A different app with only the package and its declared dependency set.
import assert from 'node:assert/strict';
import {
	cpSync,
	mkdirSync,
	mkdtempSync,
	rmSync,
	symlinkSync,
	writeFileSync,
	readFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, join, dirname } from 'node:path';
import { execFileSync } from 'node:child_process';

const root = mkdtempSync(join(tmpdir(), 'engine-consumer-'));
try {
	const pkg = JSON.parse(readFileSync('packages/engine/package.json', 'utf8'));
	const modules = join(root, 'node_modules');
	const engine = join(modules, pkg.name);
	mkdirSync(engine, { recursive: true });
	for (const name of ['package.json', 'src'])
		cpSync('packages/engine/' + name, join(engine, name), { recursive: true });
	for (const name of Object.keys({ ...pkg.dependencies, ...pkg.peerDependencies })) {
		const path = join(modules, name);
		mkdirSync(dirname(path), { recursive: true });
		symlinkSync(resolve('node_modules', name), path, 'dir');
	}
	writeFileSync(
		join(root, 'package.json'),
		JSON.stringify({ name: 'library-desk', type: 'module', private: true })
	);
	mkdirSync(join(root, 'components'));
	writeFileSync(
		join(root, 'components/Book.svelte'),
		'<script lang="ts">let {title}: {title:string}=$props()</script><h2>{title}</h2>'
	);
	writeFileSync(
		join(root, 'example.ts'),
		`
 import {compose,queryResolver,transport} from '@harness/engine';
 import {design,inventory} from '@harness/engine/design';
 import {assemble,resource} from '@harness/engine/runtime';
 import {compilePage,viewPlugin} from '@harness/engine/compiler';
 import assert from 'node:assert/strict';
 const recipe=design(inventory('components').filter(c=>c.source==='Book.svelte'),[{role:'Book',props:{title:'label'}}],'./components/');
 const code=compose(recipe.catalog,recipe.views);
 const plugin=viewPlugin(process.cwd(),['package.json','components.json'],()=>[{id:'books',source:code}]);
 const watches=()=>{
  const files=[];
  plugin.load.call({addWatchFile:file=>files.push(file)},plugin.resolveId('virtual:harness-views'));
  return files;
 };
 assert.deepEqual(watches(),['package.json']);
 await Bun.write('components.json',JSON.stringify({version:1,changes:[]}));
 assert.deepEqual(watches(),['package.json','components.json']);
 const read=queryResolver('books',[{key:'label',label:'Book',grant:'read',write:'never'}],p=>p.actor===p.owner);
 const data=await read({operation:'books',select:['label']},{owner:'a',actor:'a',workspace:'desk',grants:['read']},async()=>[{label:'Dune',secret:42}]);
 assert.deepEqual(data.data,[{label:'Dune'}]);
 const store=resource({dataset:'books',version:1,open:()=>null,authorize:()=>true,validate:x=>x});
 let snapshot;
 store.subscribe(s=>snapshot=s);
 store.seed({source:'design',workspace:'desk',owner:'a'},data.data);
 assert.equal(snapshot.data[0].label,'Dune');
 const graph=assemble({book:{needs:{},produces:'book',run:()=>snapshot.data[0]}},[{id:'read',use:'book',bind:{}}],'read');
 const book=await graph.run();
 const page=await compilePage('server',{parts:process.cwd(),entry:"import Page from './Shelf.svelte';import {render} from 'svelte/server';export const show=vm=>render(Page,{props:{vm}}).body",out:process.cwd(),virtual:{'Shelf.svelte':code},alias:{}});
 await Bun.write('server.cjs',page.js);
 assert.match(require('./server.cjs').show(book),/<h2>Dune<\\/h2>/);
 assert.equal(transport('books','Book.click').envelope({save:false,serverClick:'none'},'Book.click',{private:true},0,'1'),null);
 console.log('External project rendered Dune using the copied engine package and declared dependencies.');
 `
	);
	console.log(
		execFileSync('bun', ['example.ts'], {
			cwd: root,
			encoding: 'utf8',
			stdio: ['ignore', 'pipe', 'inherit']
		}).trim()
	);
} finally {
	rmSync(root, { recursive: true });
}
