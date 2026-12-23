// @harness-uid u_4me2b75l74
// The review shell runs only in the local spike. It sends data-only definitions to the mock frame.
export const actionStyles = `
#actions label,#actions label>span{display:block;color:#bebdb7;font-size:13px}
#actions select,#actions input:not([type=checkbox]){width:100%;margin:4px 0 7px;color:#faf8f0}
#actions .pair{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:10px}
#actions .row{padding:8px 0;border:0}#actions h2{margin:11px 0 6px}
#actions article{border:1px solid #464641;padding:12px;border-radius:12px;background:#191919;margin-top:10px}
#actions code{display:block;overflow-wrap:anywhere;font-size:12px}
#actions ol{padding-left:24px;margin-bottom:4px;color:#d5d5cf;font-size:13px}
#actions input:disabled,#actions select:disabled{opacity:.45}
#actions input[type=checkbox]{accent-color:#f7c840}#message{color:#8bd2b4}
#actions summary{font-weight:500}#actions button{font-size:13px}
aside nav{gap:6px}aside nav button{padding:6px 10px}
`;
export const actionEditor = `
<div id="actions" hidden>
<span class="tag">Plans · mock data</span>
<h1>Plan a button</h1>
<p>Choose a control, then try it on the page. Changes stay in this preview.</p>
<label>Component and action<select id="control"></select></label>
<div class="pair">
<label>Preference<select id="target"></select></label>
<label>Change<select id="update"><option value="toggle">Toggle</option><option value="on">Set on</option><option value="off">Set off</option></select></label>
</div>
<label>Data sent to server<select id="route"><option value="client">Nothing · client only</option><option value="signal">Action only · no field value</option><option value="value">Action and selected boolean</option></select></label>
<div class="pair">
<label><input type="checkbox" id="local"> Update this view</label>
<label><input type="checkbox" id="save"> Save for this user</label>
</div>
<details><summary>Add a field with permissions</summary>
<p>New user fields in this spike are true or false.</p>
<label>Storage<select id="fieldLocation"><option value="client">Client only</option><option value="account">Account · may sync</option></select></label>
<label>Field name<input id="newField" placeholder="compactLayout" maxlength="40"></label>
<div class="pair">
<label>Who can read<select id="readRule" required><option value="">Choose…</option><option value="owner">Owner</option><option value="ownerWithGrant">Owner + grant</option></select></label>
<label>Who can write<select id="writeRule" required><option value="">Choose…</option><option value="ownerWithGrant">Owner + grant</option><option value="never">Nobody</option></select></label>
</div>
<button id="createField">Add to mock schema</button></details>
<h2>Factory triggers</h2>
<p>Choose a mock factory or leave the trigger off.</p>
<div class="pair">
<label>Client · button event<select id="clientClick"></select></label>
<label>Server · button event<select id="serverClick"></select></label>
<label>Client · value changes<select id="clientChange"></select></label>
<label>Server · value changes<select id="serverChange"></select></label>
</div>
<div class="row"><button aria-pressed="true" id="apply">Apply plan</button>
<button id="clearAction">Unbind</button><button id="export">Export JSON</button></div>
<p id="message" role="status"></p>
<article><b>Values after the last action</b><div class="pair"><code id="localValue"></code><code id="savedValue"></code></div>
<p id="permission"></p><code id="outbound"></code><ol id="trace"></ol>
<label><input id="deny" type="checkbox"> Simulate denied access</label></article>
<details><summary>Plan wiring and missing modules</summary><p id="gaps"></p><p id="wires"></p>
<p>Bindings apply to every row of that component. Private controls inside components need an exposed callback. Applying a plan starts fresh mock state.</p></details>
</div>`;
export const actionScript = `
const frame=document.querySelector('iframe');
const {controls,primary,initial,initialBindings,baseFields,dependencies,wire,actionPlan,fieldPolicy}=Events;
let bindings=structuredClone(initialBindings),fields=structuredClone(baseFields),last;
const triggers=['clientClick','serverClick','clientChange','serverChange'];
const value=id=>el(id).value;
const message=text=>el('message').textContent=text;
for(const [key,name] of Object.entries(controls))el('control').add(new Option(key+' · '+name,key));
for(const key of triggers)for(const name of actionPlan.shape[key].options)el(key).add(new Option(name==='none'?'Off':name,name));
function populate(){
 el('target').replaceChildren();
 for(const f of fields)el('target').add(new Option(f.name,f.name));
}
function rules(){
 const field=fields.find(f=>f.name===value('target'));
 el('route').disabled=field.location==='client';
 if(field.location==='client')el('route').value='client';
 const device=value('route')==='client';
 el('route').querySelector('[value=value]').disabled=field.write==='never';
 if(field.write==='never'&&value('route')==='value')el('route').value='signal';
 const send=value('route')==='value';
 if(send){el('local').checked=true;el('save').checked=true}
 el('save').disabled=field.write==='never'||device||send;
 el('local').disabled=send;
 el('serverClick').disabled=device;
 if(field.write==='never'||device)el('save').checked=false;
 el('clientChange').disabled=!el('local').checked;
 el('serverChange').disabled=!el('save').checked;
 el('permission').textContent='Read · '+(field.read==='owner'?'owner':'owner + preferences:read')+'  /  Write · '+(field.write==='never'?'never':'owner + preferences:write');
}
function inspect(){
 const key=value('control'),plan=bindings[key]||initial;
 for(const id of ['target','update',...triggers])el(id).value=plan[id];
 for(const id of ['local','save'])el(id).checked=plan[id];
 el('route').value=plan.sendValue?'value':(!plan.save&&plan.serverClick==='none'?'client':'signal');
 rules();display();
 message(bindings[key]?'Bound · '+controls[key]:'Default behavior only. Apply a plan to add an action.');
}
function display(){
 const key=value('target');
 el('localValue').textContent='view.'+key+' = '+(last?.view[key]??false);
 el('savedValue').textContent='user.'+key+' = '+(last?.server.user[key]??false);
 el('outbound').textContent=last?.sent?'Last request · '+JSON.stringify(last.sent):'No data sent';
 el('trace').replaceChildren(...(last?.trace||[]).map(text=>{const li=document.createElement('li');li.textContent=text;return li}));
}
function preview(){
 const compiled=wire(bindings,undefined,fields);
 el('gaps').textContent=compiled.gaps.length?JSON.stringify(compiled.gaps):'All selected mock modules are available.';
 el('wires').textContent=Object.entries(bindings).map(([name,p])=>name+' → plans.preference → '+p.target+' · '+triggers.map(k=>dependencies[p[k]]).filter(Boolean).join(', ')).join(' / ');
 frame.contentWindow.postMessage({kind:'preview-plan',bindings,fields,denied:el('deny').checked},'*');
}
el('control').onchange=inspect;
for(const id of ['target','local','save','route'])el(id).onchange=()=>{rules();display()};
el('deny').onchange=preview;
el('createField').onclick=()=>{
 const proposed=fieldPolicy.safeParse({name:value('newField'),location:value('fieldLocation'),type:'boolean',read:value('readRule'),write:value('writeRule')});
 if(!proposed.success)return message('Enter a field name and choose both read and write permissions.');
 if(fields.some(f=>f.name===proposed.data.name))return message('This field already exists.');
 if(fields.length>=30)return message('The preview supports 30 fields.');
 fields.push(proposed.data);populate();el('target').value=proposed.data.name;rules();display();
 el('newField').value=el('readRule').value=el('writeRule').value='';
 el('createField').closest('details').open=false;
 message('Field added. Apply the plan to bind the button.');
};
el('apply').onclick=()=>{
 const next={sendValue:value('route')==='value',target:value('target'),update:value('update'),local:el('local').checked,save:el('save').checked};
 for(const key of triggers)next[key]=el(key).disabled?'none':value(key);
 const proposed={...bindings,[value('control')]:next};
 try{wire(proposed,undefined,fields)}catch{return message('Check the selected permissions and callbacks.')}
 bindings=proposed;preview();message('Plan applied. Try the selected control on the page.');
};
el('clearAction').onclick=()=>{delete bindings[value('control')];preview();inspect()};
el('export').onclick=()=>{
 const plan={version:1,page:'Plans',...manifest,actions:wire(bindings,undefined,fields),dependencies};
 const link=document.createElement('a');
 link.download='Plans.plan.json';link.href=URL.createObjectURL(new Blob([JSON.stringify(plan,null,2)],{type:'application/json'}));
 link.click();setTimeout(()=>URL.revokeObjectURL(link.href),2000);
};
addEventListener('message',e=>{
 if(e.source!==frame.contentWindow)return;
 if(e.data?.kind==='preview-ready'){preview();return}
 if(e.data?.kind==='invalid-plan'){message('Invalid preview definition.');return}
 if(e.data?.kind!=='plan-result')return;
 last=e.data.result;
 if(last.trace.length&&bindings[last.control]&&last.control!==value('control')){
   el('control').value=last.control;inspect();
 }
 display();
});
populate();inspect();
`;
