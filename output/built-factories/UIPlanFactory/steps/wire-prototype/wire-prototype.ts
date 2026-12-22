export async function executeWirePrototype(input: Record<string, unknown>, deps: { 'wiring-files': (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const fail = (code: string, message?: string): Error => { const e: any = new Error(message || code); e.code = code; return e; };
  const kebab = (text: unknown): string => {
    const s = text === null || text === undefined ? '' : String(text);
    return s.replace(/([a-z0-9])(?=[A-Z])/g, '$1-').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+/, '').replace(/-+$/, '');
  };
  const wordsOf = (text: unknown): string[] => {
    if (text === null || text === undefined) return [];
    const stripped = String(text).normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    return kebab(stripped).split('-').filter((w: string) => w.length > 0);
  };
  const sensitiveWords = new Set(['send','sends','sending','resend','reply','replies','pay','pays','payment','buy','buys','purchase','charge','charges','delete','deletes','remove','removes','destroy','wipe','approve','approves','approval','authorize','authorizes','vault','secret','secrets','password','passwords','signin','signout','login','logout','sent','paying','paid','transfer','transfers','withdraw','refund','checkout','deleting','deleted','removing','discard','discards','erase','revoke','approving','approved','grant','credential','credentials','passkey','token','tokens','unlock','publish','publishes','publishing','published','deploy','deploys','deploying','deployed','share','shares','sharing','shared','invite','invites','inviting','invited','disconnect','disconnects','disconnecting','disconnected','transferring','transferred','discarding','discarded','revokes','revoking','revoked','removal','envoyer','envoie','envoi','envoye','repondre','payer','paie','paiement','acheter','achat','facturer','supprimer','supprime','suppression','effacer','efface','detruire','retirer','retire','enlever','approuver','approuve','approbation','autoriser','autorise','autorisation','coffre','connexion','deconnecter','deconnecte','deconnexion','transferer','transfere','transfert','virement','rembourser','remboursement','abandonner','jeter','ignorer','revoquer','revoque','revocation','publier','publie','publication','deployer','deploie','deploiement','partager','partage','inviter','invitation','accorder','deverrouiller','jeton']);
  const isSensitiveText = (text: unknown): boolean => {
    const w = wordsOf(text);
    for (const x of w) if (sensitiveWords.has(x)) return true;
    for (let i = 0; i + 1 < w.length; i++) {
      const a = w[i]; const b = w[i + 1];
      if (a === 'sign' && (b === 'in' || b === 'out')) return true;
      if (a === 'log' && (b === 'in' || b === 'out')) return true;
      if (a === 'secure' && b === 'browser') return true;
      if (a === 'se' && b === 'connecter') return true;
    }
    for (let i = 0; i + 2 < w.length; i++) if (w[i] === 'mot' && w[i + 1] === 'de' && w[i + 2] === 'passe') return true;
    return false;
  };
  if (!input || typeof input !== 'object') throw fail('WIRING_UNREADABLE');
  const pageInput = input['validated target name'];
  if (typeof pageInput !== 'string' || pageInput.length === 0) throw fail('WIRING_UNREADABLE');
  let result: any;
  try {
    result = await deps['wiring-files']('read', { page: pageInput, inventory: input['DOM element inventory'], sections: input['plan-sections output'], shared: input['plan-shared output'] });
  } catch (_) { throw fail('WIRING_UNREADABLE'); }
  if (!result || typeof result !== 'object' || !Array.isArray(result.controls) || !Array.isArray(result.factories) || !Array.isArray(result.earlier)) throw fail('WIRING_UNREADABLE');
  let factories: any[] = result.factories;
  let earlier: any[] = result.earlier;
  if (Array.isArray(input['page factories'])) factories = input['page factories'] as any[];
  if (Array.isArray(input['earlier page bindings'])) earlier = input['earlier page bindings'] as any[];
  const controls: any[] = result.controls;
  const pageName: string = typeof result.page === 'string' && result.page.length > 0 ? result.page : pageInput;
  const arr = (v: unknown): any[] => Array.isArray(v) ? v : [];
  interface StepInfo { factory: string; step: any; }
  const allSteps: StepInfo[] = [];
  for (const f of factories) {
    if (!f || typeof f !== 'object') continue;
    for (const s of arr(f.steps)) allSteps.push({ factory: String(f.name), step: s });
  }
  const usable = (info: StepInfo): boolean => !!(info.step && info.step.owner !== null && info.step.owner !== undefined);
  const isSensitiveStep = (info: StepInfo): boolean => {
    const s = info.step;
    if (isSensitiveText(info.factory) || isSensitiveText(s.id) || isSensitiveText(s.summary)) return true;
    for (const o of arr(s.outsideActions)) if (isSensitiveText(o)) return true;
    return false;
  };
  const isSensitiveControl = (c: any): boolean => {
    if (!c || c.kind !== 'action') return false;
    return isSensitiveText(c.name) || isSensitiveText(c.label) || isSensitiveText(c.component) || isSensitiveText(pageInput) || isSensitiveText(pageName);
  };
  const bindings: any[] = [];
  const openControls: any[] = [];
  const remembered: string[] = [];
  const base = (c: any) => ({ id: c.id, kind: c.kind, selector: c.selector, label: c.label, component: c.component, prop: c.prop, list: c.list !== undefined ? c.list : null, route: c.route !== undefined ? c.route : null });
  const bindStep = (c: any, factory: string, stepId: string, port: string, owner: any, source: string) => {
    bindings.push({ ...base(c), factory, step: stepId, port, module: owner && owner.module !== undefined ? owner.module : null, moduleSha256: owner && owner.moduleSha256 !== undefined ? owner.moduleSha256 : null, definitionSha256: owner && owner.definitionSha256 !== undefined ? owner.definitionSha256 : null, source });
  };
  for (const c of controls) {
    if (!c || typeof c !== 'object') continue;
    if (c.route !== null && c.route !== undefined) {
      bindings.push({ ...base(c), factory: 'route', step: c.route, port: 'navigate', module: 'route ' + String(c.route), moduleSha256: null, definitionSha256: null, source: 'link' });
      continue;
    }
    let bound = false;
    if (c.kind === 'action') {
      const target = kebab(c.name);
      const argsArr = arr(c.args);
      const candidates: { info: StepInfo; port: string }[] = [];
      for (const info of allSteps) {
        if (!usable(info) || !info.step || info.step.id !== target) continue;
        const inputs = arr(info.step.inputs);
        let port: string;
        if (argsArr.length === 0) { if (inputs.length !== 1) continue; port = String(inputs[0]); }
        else {
          let ok = true;
          for (const a of argsArr) if (!inputs.includes(kebab(a))) { ok = false; break; }
          if (!ok) continue;
          port = kebab(argsArr[0]);
        }
        candidates.push({ info, port });
      }
      if (candidates.length === 1) { bindStep(c, candidates[0].info.factory, String(candidates[0].info.step.id), candidates[0].port, candidates[0].info.step.owner, 'exact'); bound = true; }
    } else if (c.kind === 'field') {
      const target = kebab(c.name);
      const candidates: StepInfo[] = [];
      for (const info of allSteps) {
        if (!usable(info) || !info.step) continue;
        if (arr(info.step.outputs).includes(target)) candidates.push(info);
      }
      if (candidates.length === 1) { bindStep(c, candidates[0].factory, String(candidates[0].step.id), target, candidates[0].step.owner, 'exact'); bound = true; }
    }
    if (bound) continue;
    if (isSensitiveControl(c)) { remembered.push(c.label !== undefined && c.label !== null ? String(c.label) : ''); continue; }
    let reused = false;
    for (const e of earlier) {
      if (!e || typeof e !== 'object' || e.id !== c.id) continue;
      if (c.kind === 'action' && e.factory === 'route' && e.step === 'view') {
        bindings.push({ ...base(c), factory: 'route', step: 'view', port: 'none', module: 'route /view', moduleSha256: null, definitionSha256: null, source: 'reused' });
        reused = true; break;
      }
      const portsFor = (info: StepInfo): any[] => c.kind === 'action' ? arr(info.step.inputs) : c.kind === 'field' ? arr(info.step.outputs) : [];
      let found: StepInfo | null = null;
      for (const info of allSteps) {
        if (!usable(info) || isSensitiveStep(info)) continue;
        if (info.factory === e.factory && String(info.step.id) === String(e.step) && portsFor(info).includes(e.port)) { found = info; break; }
      }
      if (found) { bindStep(c, found.factory, String(found.step.id), String(e.port), found.step.owner, 'reused'); reused = true; break; }
    }
    if (reused) continue;
    openControls.push({ id: c.id, kind: c.kind, selector: c.selector, label: c.label, name: c.name, args: c.args !== undefined ? c.args : [], component: c.component, prop: c.prop, list: c.list !== undefined ? c.list : null });
  }
  if (remembered.length > 0) throw fail('BINDING_NOT_GUESSED', 'Needs an exact match: ' + remembered.join(', '));
  const offerSteps = allSteps.filter((info) => usable(info) && !isSensitiveStep(info));
  const hasOpenAction = openControls.some((c: any) => c.kind === 'action');
  const hasOpenField = openControls.some((c: any) => c.kind === 'field');
  const actionOffers: any[] = [];
  if (hasOpenAction) {
    for (const info of offerSteps) for (const p of arr(info.step.inputs)) actionOffers.push({ factory: info.factory, step: String(info.step.id), port: p, summary: info.step.summary });
    actionOffers.push({ factory: 'route', step: 'view', port: 'none', summary: 'Only changes what this page shows. No step is called.' });
  }
  const fieldOffers: any[] = [];
  if (hasOpenField) {
    for (const info of offerSteps) for (const p of arr(info.step.outputs)) fieldOffers.push({ factory: info.factory, step: String(info.step.id), port: p, summary: info.step.summary });
  }
  return { 'exact bindings': { page: pageName, bindings }, 'open controls': { controls: openControls, actionOffers, fieldOffers } };
}
