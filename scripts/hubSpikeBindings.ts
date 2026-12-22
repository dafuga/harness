// The model chooses components and values, never executable markup or import paths.
export const fixture = `<script>
 import AppShell from './AppShell.svelte';
 import BrowserBar from './BrowserBar.svelte';
 import PageHeader from './PageHeader.svelte';
 import Modal from '$shared/shared-primitives/Modal.svelte';
 import ListGroup from './ListGroup.svelte';
 import ListRow from './ListRow.svelte';
 import NumberTile from './NumberTile.svelte';
 import AgentCard from './AgentCard.svelte';
 import TaskCard from './TaskCard.svelte';
 import PartCard from './PartCard.svelte';
 import PlatformCard from './PlatformCard.svelte';
 import {kinds} from '$reports/lib/projects-sessions/hub-home/platformsView';
 import Meter from './Meter.svelte';
 import LoadMeter from '$hub/built/components/shared-primitives/LoadMeter.svelte';
 import SignInPage from '$hub/components/accounts-access/SignInPage.svelte';
 import {provideHomeCosChat} from './hubHomeChatContext.svelte';
 import '$reports/lib/styles/hub-home/opus-home.css';
 let {model,start}=$props();
 const chat=provideHomeCosChat();
 let selected=$state(null),filter=$state(''),query=$state(''),column=$state(0);
 const view=$derived($model.data);
 const page=$derived(view.page);
 const design=$derived(view.design);
 const frame=$derived(view.frame);
 const board=$derived(design.sections.every(section=>section.component==='TaskCard'));
 function visible(item){
 return !board||((!filter||filter===design.tabs[0]||item.meta===filter)&&note(item.title,item.detail,item.meta).toLowerCase().includes(query.trim().toLowerCase()));
 }
 const alerts={needsYou:8,vaultPending:5,remindersDue:0,overloaded:0};
 const show=(item,action='Details')=>selected={item,action};
 const navigate=(target)=>show({title:typeof target==='string'?target:page,detail:'This preview uses local mock data.'},'Preview');
 $effect(()=>{if(chat.target){chat.close();navigate('Chat')}});
 function activate(key,item,action){
  const change=view.actions[key];
  if(!change) throw Error('Unbound action');
  if(change.effect==='toggle' && action==='Toggle'){
   const copy=structuredClone($model.data);
   copy.design.sections[change.section].items[change.row].value=item.value==='On'?'Off':'On';
   model.seed(view.scope,copy);
   return;
  }
  show(item,action);
 }
 const note=(...parts)=>[...new Set(parts.flatMap(v=>v?v.split(' · '):[]))].join(' · ');
 const meter={now:Date.parse('2026-12-21T10:30Z'),quota:[20,100].map((left,i)=>({provider:i?'codex':'claude',readAt:'2026-12-21T10:30Z',id:'example'+i,limits:[{id:'weekly',label:'Weekly',left,resetsAt:null}]}))};
 const numeric=s=>Number.parseInt(s,10)||0;
</script>
{#snippet itemView(item,kind,key)}
 {@const call=(label)=>activate(key,item,label)}
 {@const open=()=>call('Details')}
 {@const buttons=item.actions.map(label=>({label,tone:label==='Done'?'ok':undefined}))}
 {@const press=i=>call(item.actions[i])}
 <div class="entry" data-binding={key}>
 {#if kind==='AgentCard'}
 <AgentCard agent={{name:item.title,activity:item.detail,status:{label:item.status,tone:item.status==='running'?'working':'ok'}}} source={{model:item.meta,machine:item.value,state:item.status}} {open} chat={()=>call('Open chat')}/>
 {:else if kind==='NumberTile'}
 <NumberTile id={key} label={item.title} number={numeric(item.value)} status={item.detail||item.status} {open}/>
 {:else if kind==='TaskCard'}
 <TaskCard id={key} title={item.title} project={item.meta} time={item.value} status={item.status} summary={item.detail} {open} action={item.actions.length?{label:item.actions[0],run:()=>press(0)}:undefined}/>
 {:else if kind==='LoadMeter'}
 {@const values=item.value.split(',').map(numeric)}
 <ListGroup title={item.title} label="Details" {open} status={note(item.detail,item.status)}>
 <LoadMeter cpu={values[0]} memory={values[1]} disk={values[2]} offline={item.status.toLowerCase()==='offline'}/>
 <ListRow title={item.meta||item.status} {buttons} buttonTapped={press}/>
 </ListGroup>
 {:else if kind==='PartCard'}
 <PartCard part={{id:item.title,title:item.title,category:'Pages',status:item.status||'Unknown'}} onOpen={open}/>
 {:else if kind==='PlatformCard'}
 {@const id=item.title.toLowerCase()}
 {@const rows=item.value.split(' · ').flatMap(chunk=>Array.from({length:Math.min(200,numeric(chunk))},()=>({on:[id],kind:kinds.find(k=>chunk.toLowerCase().endsWith(k.toLowerCase()))})))}
 <PlatformCard p={{id,name:item.title,technology:item.detail,status:item.status,version:item.meta}} {rows} choose={open}/>
 {:else if kind==='Meter'}
 <ListGroup title={item.title} label="Details" {open} status={item.detail}><Meter label={item.title} display={item.value} value={numeric(item.value)} note={note(item.meta,item.status)}/>
 {#if buttons.length}<div class="controls">{#each buttons as button,i}<button onclick={()=>press(i)}>{button.label}</button>{/each}</div>{/if}</ListGroup>
 {:else if kind==='SignInPage'}
 <h2>{item.title}</h2><p>{item.detail}</p><strong class="pair">{item.value}</strong><p>{item.meta}</p><p>{item.status}</p>
 <div class="controls">{#each item.actions as label}<button onclick={()=>call(label)}>{label}</button>{/each}</div>
 {:else if kind==='ListRow'}
 {@const toggle=view.actions[key].effect==='toggle'}
 <ListRow title={item.title} quietLine={note(item.detail,item.meta,item.status,toggle?'':item.value)} {open} {buttons} buttonTapped={press} control={toggle?{value:item.value==='On',changed:()=>call('Toggle')}:undefined}/>
 {/if}
 </div>
{/snippet}
{#snippet content()}
 <PageHeader title={design.title} summary={design.summary}/>
  {#if board}<input class="find-task" type="search" bind:value={query} placeholder="Find a task" aria-label="Find a task"/>{/if}
 {#if design.tabs.length}<div class="controls">{#each design.tabs as tab,i}<button aria-pressed={filter?filter===tab:i===0} onclick={()=>{filter=tab;if(!board)navigate(tab)}}>{tab}</button>{/each}</div>{/if}
 {#if board}<div class="controls columns">{#each design.sections as group,i}<button aria-pressed={column===i} onclick={()=>column=i}>{group.heading}</button>{/each}</div>{/if}
 <div class="groups" class:board>
 {#each design.sections as section,i}
 {@const kind=section.component}
 {#snippet items()}
 {#each section.items as item,j}
 {#if visible(item)}{@render itemView(item,kind,i+'-'+j)}{/if}
 {/each}
 {#if board&&!section.items.some(visible)}<p class="mut">No matching tasks</p>{/if}
 {/snippet}
 {#if board}
 <section class="column" class:current={column===i}><h2>{section.heading}</h2>{@render items()}</section>
 {:else if kind==='ListRow'}
 <ListGroup title={section.heading}>{@render items()}</ListGroup>
 {:else}
 {#if !board && section.heading && section.heading!==section.items[0].title}<h2>{section.heading}</h2>{/if}
 <div class="segments" data-kind={kind}>{@render items()}</div>
 {/if}
 {/each}
 </div>
{/snippet}
{#if view.layout==='AppShell'}
 <AppShell activePage={page==='platforms'?'projects':page} scope="work" pageScope={true} mockMode={true} {alerts} onNavigate={navigate} onScopeChange={navigate} onOpenVault={()=>navigate('Vault')} account={{name:'Daniel Fugere',open:navigate,meter}}>
 {@render content()}
 </AppShell>
{:else if page==='signin'}
 <SignInPage>{#each design.sections as section,i}{#each section.items as item,j}{@render itemView(item,section.component,i+'-'+j)}{/each}{/each}</SignInPage>
{:else}
 {#if frame}
 <div class="review">
 <div class="review-line"><button aria-label="Back" onclick={()=>navigate('Back')}>‹</button><div><strong>{frame.title}</strong><div class="mut">{frame.project}</div></div><button onclick={()=>navigate('Comments')}>{frame.comments} comments</button></div>
 <div class="review-line"><code>{frame.revision}</code><span>{frame.status}</span><span>{frame.review}</span></div>
 <div class="mut">{frame.caption}</div>
 {#if frame.environment}<BrowserBar environments={[{id:'mock',name:frame.environment,state:'ready',canBeOpened:'yes',version:frame.version}]} address="https://staging.example.test" allowedHosts={["staging.example.test"]} selectedEnvironmentId="mock" version={frame.version} onReload={()=>navigate('Reload')} onPickEnvironment={navigate}/>{/if}
 </div>
 {/if}
 <main class="canvas" class:light={page==='app'}>{@render content()}</main>
{/if}
{#if selected}
 <Modal title={selected.item.title} isOpen={true} variant="section" onClose={()=>selected=null}>
 <p>{selected.item.detail}</p><p>{selected.action} · Local preview</p>
 </Modal>
{/if}`;
