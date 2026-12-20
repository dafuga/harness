const rec=(v:unknown):Record<string,unknown>=>typeof v==='object'&&v!==null&&!Array.isArray(v)?v as Record<string,unknown>:{};
const str=(v:unknown):string|null=>{if(typeof v==='string'){const t=v.trim();return t?t:null;}if(typeof v==='number'&&Number.isFinite(v))return String(v);return null;};
const num=(v:unknown):number|null=>{if(typeof v==='number'&&Number.isFinite(v))return v;if(typeof v==='string'&&v.trim()!==''&&Number.isFinite(Number(v)))return Number(v);return null;};
const boolv=(v:unknown):boolean|null=>typeof v==='boolean'?v:null;
const pick=(r:Record<string,unknown>,ks:string[]):unknown=>{for(const k of ks)if(r[k]!==undefined&&r[k]!==null)return r[k];return undefined;};
const pstr=(r:Record<string,unknown>,ks:string[]):string|null=>str(pick(r,ks));
const fail=(code:string,msg:string):never=>{const e=new Error(msg)as Error&{code:string};e.code=code;throw e;};
const low=(s:string):string=>s.toLowerCase();
function ptok(v:unknown):string|null{const s=str(v);if(!s)return null;const t=s.trim().replace(/^\/+|\/+$/g,'').toLowerCase();return t?t:null;}
function pageVals(v:unknown):string[]{if(!Array.isArray(v))return[];const o:string[]=[];for(const x of v){const s=typeof x==='string'?ptok(x):ptok(pick(rec(x),['id','key','slug','path','page','name']));if(s)o.push(s);}return o;}
function checkUn(...rs:Record<string,unknown>[]):void{for(const r of rs){for(const k of ['authorized','authorised','isAuthorized','isAuthorised','canAccess','canView','accessGranted','hasAccess'])if(boolv(r[k])===false)fail('UNAUTHORIZED_ACCESS','Access is denied.');const a=pstr(r,['access','permission','accessLevel']);if(a&&['denied','none','no-access','unauthorized','unauthorised','forbidden','revoked'].includes(low(a)))fail('UNAUTHORIZED_ACCESS','Access is denied.');if(boolv(r['permissionDenied'])===true||boolv(r['accessDenied'])===true)fail('UNAUTHORIZED_ACCESS','Access is denied.');const st=low(pstr(r,['status','state'])||'');if(['unauthorized','unauthorised','forbidden','access-denied'].includes(st))fail('UNAUTHORIZED_ACCESS','Access is denied.');}}
function checkRev(...rs:Record<string,unknown>[]):void{for(const r of rs)for(const k of ['revisionConflict','hasRevisionConflict','revision_conflict'])if(boolv(r[k])===true)fail('REVISION_CONFLICT','Revision conflict.');}
function revPair(e:unknown,a:unknown):void{const en=num(e);const an=num(a);if(en!==null&&an!==null&&en!==an)fail('REVISION_CONFLICT','Revision conflict.');}
function stepFromText(v:unknown):number{const raw=str(v);if(!raw)return 0;const t=raw.trim().toLowerCase().replace(/[\s_]+/g,'-').replace(/[^a-z0-9.:-]+/g,'-').replace(/-+/g,'-').replace(/^-+|-+$/g,'');if(t.includes('comparison-ready')||t.includes('shown-in-compare')||t.includes('in-compare')||t.includes('compare-ready')||t.includes('visible-in-compare')||t.includes('shown-in-comparison')||t.includes('waits-for-your-ok')||t.includes('waiting-for-your-ok')||t.includes('waiting-for-ok')||t.includes('awaiting-your-ok')||t.includes('awaiting-ok')||t.includes('needs-your-ok')||t.includes('needs-ok')||t.includes('pending-approval')||t.includes('awaiting-approval')||t==='approved'||t==='accepted'||t==='resolved'||t==='shown'||t==='compared'||t==='comparing'||t.includes('displayed-in-compare')||t.includes('seen-in-compare'))return 4;if(t.includes('ready')||t.includes('new-version')||t.includes('version-published')||t==='published'||t==='built'||t.includes('build-ready')||t.includes('preview-ready'))return 3;if(t.includes('working')||t.includes('in-progress')||t.includes('changed')||t.includes('fix-applied')||t.includes('changes-applied')||t.includes('change-applied')||t==='applied'||t.includes('editing')||t.includes('fixing'))return 2;if(t.includes('comment-sent')||t.includes('sent')||t==='created'||t==='posted'||t==='submitted'||t==='open'||t==='new')return 1;return 0;}
function side(raw:unknown){const r=rec(raw);const rawStr=(typeof raw==='string'||typeof raw==='number')?str(raw):null;const id=pstr(r,['id','prototypeVersionId','versionId'])||rawStr;const version=pstr(r,['version','versionNumber','semver'])||(rawStr&&!/^v\d/i.test(rawStr)?rawStr:null);const key=pstr(r,['key','shortKey','slug','tag'])||id||version;const labelRaw=pstr(r,['label','name','title']);const core=version?version.replace(/^v(?=\d)/i,''):(key&&/^v\d/i.test(key)?key.slice(1):null);const label=labelRaw||(core?'Version '+core:key);return{raw:r,present:!!(id||key||version||labelRaw||pstr(r,['buildId','build_id'])),kind:pstr(r,['kind','type','selectionKind']),key:key,id:id,version:version,label:label,revision:num(pick(r,['revision','rev'])),buildId:pstr(r,['buildId','build_id']),environmentId:pstr(r,['environmentId','envId','environment_id']),selection:pstr(r,['selection','selectedAs']),status:pstr(r,['status','state'])};}
function sideOut(sd:ReturnType<typeof side>):Record<string,unknown>{return{kind:sd.kind,key:sd.key,id:sd.id,version:sd.version,label:sd.label,revision:sd.revision,buildId:sd.buildId,environmentId:sd.environmentId,selection:sd.selection};}
function checkOld(sd:ReturnType<typeof side>):void{const r=sd.raw;if(boolv(r['available'])===false||boolv(r['buildAvailable'])===false||boolv(r['isAvailable'])===false)fail('OLD_BUILD_UNAVAILABLE','The old build is unavailable.');const st=low(sd.status||'');if(st.includes('unavailable')||st==='not-available'||st==='missing'||st==='expired')fail('OLD_BUILD_UNAVAILABLE','The old build is unavailable.');if(low(sd.kind||'').includes('build')&&!sd.buildId)fail('OLD_BUILD_UNAVAILABLE','The old build is unavailable.');}
export async function executeTrackCommentProgress(input:Record<string,unknown>,deps:{read:(action:string,request:Record<string,unknown>)=>Promise<Record<string,unknown>>}):Promise<Record<string,unknown>>{
void deps;
const inp=rec(input);
checkUn(inp,rec(inp['user']),rec(inp['actor']));checkRev(inp);
const rawTargets=pick(inp,['comparison-targets','comparisonTargets','comparison_targets','targets']);
if(rawTargets===undefined)fail('PAGE_NOT_IN_VERSION','comparison-targets is missing.');
const tgts=rec(rawTargets);checkUn(tgts);checkRev(tgts);
const L=side(pick(tgts,['left','before','versionBefore','old','from','source','baseline']));
const Rt=side(pick(tgts,['right','after','versionAfter','new','current','to','target','destination']));
if(!L.present)fail('OLD_BUILD_UNAVAILABLE','The old version is unavailable.');
if(!Rt.present)fail('PAGE_NOT_IN_VERSION','The new version is unavailable.');
checkUn(L.raw,Rt.raw);checkRev(L.raw,Rt.raw);
if((L.id&&Rt.id&&L.id===Rt.id)||(L.key&&Rt.key&&L.key===Rt.key)||(L.version&&Rt.version&&L.version===Rt.version))fail('SAME_VERSION','Both sides are the same version.');
checkOld(L);checkOld(Rt);
if(boolv(tgts['oldBuildAvailable'])===false||boolv(tgts['oldVersionAvailable'])===false||boolv(tgts['beforeAvailable'])===false)fail('OLD_BUILD_UNAVAILABLE','The old build is unavailable.');
revPair(pick(tgts,['expectedLeftRevision','expectedBeforeRevision','expectedOldRevision']),L.revision);
revPair(pick(tgts,['expectedRightRevision','expectedAfterRevision','expectedNewRevision']),Rt.revision);
if(L.revision!==null&&Rt.revision!==null&&Rt.revision<L.revision)fail('REVISION_CONFLICT','Revision conflict.');
const pageRaw=pick(tgts,['page','pageId','pageKey','pageSlug','pagePath','route','path']);
if(typeof pageRaw==='string'&&pageRaw.trim()==='')fail('PAGE_NOT_IN_VERSION','Page is not in version.');
const page:string|null=(pageRaw!==null&&typeof pageRaw==='object')?pstr(rec(pageRaw),['id','key','slug','path','name']):str(pageRaw);
const pageTok=ptok(page);
const checkPage=(sd:ReturnType<typeof side>):void=>{for(const k of ['pages','pageKeys','pageIds','availablePages','supportedPages','routes']){const v=sd.raw[k];if(Array.isArray(v)&&v.length>0&&pageTok&&!pageVals(v).includes(pageTok))fail('PAGE_NOT_IN_VERSION','Page is not in version.');}const pv=sd.raw['page'];if(typeof pv==='string'&&pageTok&&ptok(pv)!==pageTok)fail('PAGE_NOT_IN_VERSION','Page is not in version.');if(Array.isArray(pv)&&pv.length>0&&pageTok&&!pageVals(pv).includes(pageTok))fail('PAGE_NOT_IN_VERSION','Page is not in version.');};
checkPage(L);checkPage(Rt);
const rawComments=pick(inp,['comments','comment','compareComments','commentList']);
if(rawComments===undefined)fail('PAGE_NOT_IN_VERSION','comments is missing.');
let list:unknown[]=[];
if(Array.isArray(rawComments))list=rawComments;else if(typeof rawComments==='string'||typeof rawComments==='number')list=[rawComments];else{const rc=rec(rawComments);const nested=pick(rc,['comments','items','data','results','list']);if(Array.isArray(nested))list=nested;else if(Array.isArray(rc['comment']))list=rc['comment']as unknown[];else if(Object.keys(rec(rc['comment'])).length>0)list=[rc['comment']];else list=[rc];}
if(list.length===0)fail('PAGE_NOT_IN_VERSION','comments is missing.');
const recs=list.map((x:unknown):Record<string,unknown>=>typeof x==='string'||typeof x==='number'?{id:str(x)}:rec(x));
const primary=recs[0]!;
checkUn(primary,rec(primary['user']));checkRev(primary);
const cpTok=ptok(pick(primary,['page','pageId','pageKey','pageSlug','pagePath']));
if(pageTok&&cpTok&&cpTok!==pageTok)fail('PAGE_NOT_IN_VERSION','Page is not in version.');
revPair(pick(primary,['expectedBaseRevision','expectedBeforeRevision','expectedLeftRevision']),L.revision);
revPair(pick(primary,['expectedNewRevision','expectedAfterRevision','expectedRightRevision']),Rt.revision);
const expRev=num(primary['expectedRevision']);const baseRev=num(primary['baseRevision']);if(expRev!==null&&baseRev!==null&&expRev!==baseRev)fail('REVISION_CONFLICT','Revision conflict.');
const rightReadyLabel=(()=>{if(Rt.label){const b=Rt.label.trim();return /^version\b/i.test(b)?b+' ready':'Version '+b+' ready';}if(Rt.version)return 'Version '+Rt.version+' ready';if(Rt.key)return /^v\d/i.test(Rt.key)?'Version '+Rt.key.slice(1)+' ready':Rt.key+' ready';return 'New version ready';})();
const stateFor=(n:number):string=>n>=4?'comparison-ready':n===3?'new-version-ready':n===2?'session-working':'comment-sent';
const changedKeys=['sessionWorking','isWorking','workingOnIt','sessionIsWorking','sessionHasChanged','hasChanged','changedIt','sessionChanged','changedBySession','hasChanges','changesApplied','fixApplied','isChanged','sessionChangedIt'];
const boolSteps:[string[],number][]=[[changedKeys,2],[['newVersionReady','isNewVersionReady','versionReady','isVersionReady','newReady','hasNewVersion','newVersionPublished','versionPublished','isReadyForCompare','readyForCompare'],3],[['shownInCompare','isShownInCompare','inCompare','isInCompare','comparisonReady','isComparisonReady','shownInComparison','visibleInCompare','waitsForYourOk','waitingForYourOk','waitsForOk','waitingForOk','awaitingOk','awaitingYourOk','needsYourOk','needsOk','awaitingApproval','pendingApproval','resolved','isResolved','approved','isApproved','displayedInCompare','seenInCompare'],4]];
const timeSteps:[string[],number][]=[[ ['sessionChangedAt','changedAt','fixAppliedAt','changesAppliedAt','workingStartedAt','sessionStartedAt','sessionWorkingAt','editedAt','updatedAt'],2],[['newVersionReadyAt','versionReadyAt','readyAt','newVersionPublishedAt','versionPublishedAt','publishedAt','builtAt','buildReadyAt','newVersionCreatedAt','resultVersionCreatedAt'],3],[['shownInCompareAt','inCompareAt','comparedAt','comparisonReadyAt','displayedInCompareAt','approvalRequestedAt','waitsForYourOkAt','awaitingOkAt','shownAt','resolvedAt'],4]];
const build=(c:Record<string,unknown>):Record<string,unknown>=>{
let cur=1;const bump=(n:number):void=>{if(n>cur)cur=n;};
for(const k of ['status','state','phase','stepName','currentPhase','workflowStatus','lifecycleStatus','commentStatus','progressStatus'])bump(stepFromText(c[k]));
const prog=rec(c['progress']);
for(const k of ['status','state','phase','step','stepName','name','label','currentStep'])bump(stepFromText(prog[k]));
for(const ak of ['timeline','events','activity','history']){const arr=c[ak];if(Array.isArray(arr))for(const it of arr){if(typeof it==='string'||typeof it==='number')bump(stepFromText(it));else{const ir=rec(it);for(const k of ['type','event','action','name','label','status','state','kind','step'])bump(stepFromText(ir[k]));}}}
for(const src of [c,prog]){for(const k of ['currentStep','step','stepNumber','progressStep']){const n=num(src[k]);if(n!==null)bump(n===0?1:Math.min(4,Math.max(1,Math.trunc(n))));}for(const k of ['stepIndex','currentStepIndex','progressIndex']){const n=num(src[k]);if(n!==null)bump(Math.min(4,Math.max(1,Math.trunc(n)+1)));}}
for(const k of ['progressPercent','percentage','progressPercentage','completion']){const n=num(c[k]);if(n!==null)bump(n>=100?4:n>=75?3:n>=50?2:1);}
const pv=num(c['progress']);if(pv!==null)bump(pv<=4?(pv===0?1:Math.min(4,Math.max(1,Math.trunc(pv)))):(pv>=100?4:pv>=75?3:pv>=50?2:1));
for(const [ks,step] of boolSteps)for(const k of ks)if(boolv(c[k])===true)bump(step);
for(const [ks,step] of timeSteps)for(const k of ks)if(str(c[k]))bump(step);
const nvId=pstr(c,['newVersionId','newVersionKey','resultVersionId','resultingVersionId','targetVersionId','toVersionId','afterVersionId']);
const nvRec=rec(c['newVersion']);
if((nvId&&nvId!==L.id&&nvId!==L.key)||(Object.keys(nvRec).length>0&&str(pick(nvRec,['id','key','version']))))bump(3);
if(pstr(c,['comparisonId','compareId']))bump(4);
const apprRec=rec(c['approval']);const apprTxt=low(pstr(c,['approvalStatus','approvalState'])||pstr(apprRec,['status','state'])||'');
if(apprTxt&&(apprTxt.includes('pending')||apprTxt.includes('waiting')||apprTxt.includes('awaiting')||apprTxt.includes('approved')||apprTxt.includes('requested')||apprTxt.includes('resolved')))bump(4);
cur=Math.min(4,Math.max(1,cur));
const statusJoined=low(['status','state','phase','stepName','workflowStatus'].map((k:string)=>pstr(c,[k])||'').join(' ')+' '+(pstr(prog,['status','state','step','label'])||''));
const changed=changedKeys.some((k:string)=>boolv(c[k])===true)||statusJoined.includes('changed')||statusJoined.includes('applied')||!!pstr(c,['changedAt','sessionChangedAt','fixAppliedAt','changesAppliedAt']);
const approvedDone=boolv(c['approved'])===true||boolv(c['isApproved'])===true||boolv(c['resolved'])===true||boolv(c['isResolved'])===true||apprTxt.includes('approved')||apprTxt.includes('resolved')||statusJoined.includes('approved')||statusJoined.includes('resolved');
const at1=pstr(c,['sentAt','createdAt','commentedAt','postedAt','submittedAt','commentSentAt']);
const at2=pstr(c,['sessionChangedAt','changedAt','fixAppliedAt','changesAppliedAt','workingStartedAt','sessionStartedAt','sessionWorkingAt','editedAt','updatedAt']);
const at3=pstr(c,['newVersionReadyAt','versionReadyAt','readyAt','newVersionPublishedAt','versionPublishedAt','publishedAt','builtAt','buildReadyAt','newVersionCreatedAt','resultVersionCreatedAt']);
const at4=pstr(c,['shownInCompareAt','inCompareAt','comparedAt','comparisonReadyAt','displayedInCompareAt','approvalRequestedAt','waitsForYourOkAt','awaitingOkAt','shownAt','resolvedAt']);
const defs:{index:number;key:string;label:string;altLabel:string;description:string;at:string|null}[]=[{index:1,key:'comment-sent',label:'Comment sent',altLabel:'Comment sent',description:'Comment sent',at:at1},{index:2,key:'session-working',label:changed?'Session changed it':'Session is working',altLabel:changed?'Session is working':'Session changed it',description:changed?'Session changed it':'Session is working',at:at2},{index:3,key:'new-version-ready',label:rightReadyLabel,altLabel:'New version ready',description:'New version ready - '+rightReadyLabel,at:at3},{index:4,key:'shown-in-compare',label:'Shown in Compare',altLabel:'Waits for your OK',description:'Shown in Compare - Waits for your OK',at:at4}];
const steps=defs.map((d)=>{const complete=d.index<cur||(d.index===4&&approvedDone);const st=complete?'complete':d.index===cur?'current':'pending';return{index:d.index,step:d.index,key:d.key,id:d.key,name:d.key,label:d.label,title:d.label,altLabel:d.altLabel,description:d.description,status:st,state:st,done:complete,completed:complete,reached:d.index<=cur,current:d.index===cur,at:d.at,timestamp:d.at};});
return{commentId:pstr(c,['id','commentId']),commentStatus:pstr(c,['status','state']),commentState:pstr(c,['state']),page:pstr(c,['page','pageId','pageKey','pageSlug'])||page,currentStep:cur,currentStepKey:defs[cur-1]!.key,currentStepLabel:defs[cur-1]!.label,stepIndex:cur-1,currentStepIndex:cur-1,state:stateFor(cur),status:stateFor(cur),isComparisonReady:cur>=4,steps:steps,timestamps:{commentSent:at1,sessionChanged:at2,newVersionReady:at3,shownInCompare:at4}};
};
const perComment=recs.map((c)=>build(c));
const primaryProgress=perComment[0]!;
const pStep=num(primaryProgress['currentStep'])||1;
const leftKey=L.key||L.id||L.version||L.label;
const rightKey=Rt.key||Rt.id||Rt.version||Rt.label;
const cmpKey=(leftKey||'unknown')+'..'+(rightKey||'unknown');
const cmpId=L.id&&Rt.id?L.id+'->'+Rt.id:cmpKey;
const progress:Record<string,unknown>={commentId:primaryProgress['commentId'],commentStatus:primaryProgress['commentStatus'],comment:primary,sourceComment:primary,page:page||primaryProgress['page'],state:primaryProgress['state'],status:primaryProgress['status'],terminalState:pStep>=4?'comparison-ready':null,isTerminal:pStep>=4,isComparisonReady:pStep>=4,currentStep:pStep,currentStepKey:primaryProgress['currentStepKey'],currentStepLabel:primaryProgress['currentStepLabel'],stepIndex:primaryProgress['stepIndex'],currentStepIndex:primaryProgress['currentStepIndex'],steps:primaryProgress['steps'],timestamps:primaryProgress['timestamps'],comments:perComment,commentProgresses:perComment,perComment:perComment,versionBefore:sideOut(L),versionAfter:sideOut(Rt),newVersion:sideOut(Rt),versionBeforeKey:leftKey,versionBeforeId:L.id,versionBeforeVersion:L.version,versionBeforeLabel:L.label,versionBeforeRevision:L.revision,newVersionKey:rightKey,versionAfterKey:rightKey,newVersionId:Rt.id,versionAfterVersion:Rt.version,newVersionLabel:Rt.label,newVersionRevision:Rt.revision,comparisonKey:cmpKey,versionBeforeComparisonKey:cmpKey,comparisonId:cmpId,beforeKey:leftKey,afterKey:rightKey,comparisonTargets:{left:sideOut(L),right:sideOut(Rt),page:page}};
return{'comment-progress':progress};
}