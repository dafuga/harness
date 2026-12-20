export async function executeApplyDraftChange(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const fail = (code: string, message: string): never => {
    const err = new Error(message) as Error & { code: string };
    err.code = code;
    throw err;
  };
  if (!input || typeof input !== 'object') fail('UNCONFIRMED', 'input missing');
  const draftsRaw = input.drafts;
  const draftRaw = input.draft;
  const editRaw = input.edit;
  const discardRaw = input.discard;
  if (draftsRaw === undefined || draftsRaw === null) fail('UNCONFIRMED', 'drafts missing');
  if (!Array.isArray(draftsRaw)) fail('UNCONFIRMED', 'drafts invalid');
  if (draftRaw === undefined || draftRaw === null || draftRaw === '') fail('UNCONFIRMED', 'draft missing');
  let targetId: string | undefined;
  if (typeof draftRaw === 'string') targetId = draftRaw;
  else if (typeof draftRaw === 'object') {
    const idVal = (draftRaw as Record<string, unknown>).id;
    if (typeof idVal === 'string') targetId = idVal;
  }
  if (!targetId) fail('UNCONFIRMED', 'draft id missing');
  const list = draftsRaw as Array<Record<string, unknown>>;
  const found = list.find((d) => d && typeof d === 'object' && d.id === targetId);
  let base: Record<string, unknown>;
  if (found) base = { ...found };
  else if (draftRaw && typeof draftRaw === 'object') base = { ...(draftRaw as Record<string, unknown>) };
  else fail('MISSING_OR_MISMATCHED_HOST_RECEIPT', 'draft not found in drafts');
  if (typeof base.status === 'string' && base.status !== 'draft') fail('NOT_APPROVED', 'draft is not in draft state');
  let shouldDiscard = false;
  if (discardRaw === true) shouldDiscard = true;
  else if (typeof discardRaw === 'string' && discardRaw === targetId) shouldDiscard = true;
  else if (discardRaw && typeof discardRaw === 'object' && !Array.isArray(discardRaw)) {
    const dObj = discardRaw as Record<string, unknown>;
    if (dObj.id === targetId || dObj.discard === true || dObj.status === 'discarded') shouldDiscard = true;
  }
  if (shouldDiscard) {
    const discarded: Record<string, unknown> = { ...base, status: 'discarded' };
    return { updatedDraft: discarded };
  }
  const updated: Record<string, unknown> = { ...base };
  const applyFields = (src: Record<string, unknown>): boolean => {
    let changed = false;
    const fields = ['recipient', 'subject', 'body'];
    for (const f of fields) {
      if (f in src) {
        const v = src[f];
        if (typeof v !== 'string') fail('UNCONFIRMED', 'edit field invalid');
        updated[f] = v;
        changed = true;
      }
    }
    return changed;
  };
  if (editRaw && typeof editRaw === 'object' && !Array.isArray(editRaw)) {
    const eObj = editRaw as Record<string, unknown>;
    if (typeof eObj.id === 'string' && eObj.id !== targetId) fail('SCOPE_DENIED', 'edit id mismatch');
    if (typeof eObj.actor === 'string' && typeof base.actor === 'string' && eObj.actor !== base.actor) fail('SCOPE_DENIED', 'edit actor mismatch');
    let changed = applyFields(eObj);
    const nested = eObj.draft;
    if (nested && typeof nested === 'object' && !Array.isArray(nested)) {
      if (applyFields(nested as Record<string, unknown>)) changed = true;
    }
    if (changed) updated.updatedAt = typeof eObj.updatedAt === 'string' ? eObj.updatedAt : new Date().toISOString();
  } else if (typeof editRaw === 'string' && editRaw.length > 0) {
    updated.body = editRaw;
    updated.updatedAt = new Date().toISOString();
  } else if (editRaw !== undefined && editRaw !== null && typeof editRaw !== 'boolean' && typeof editRaw !== 'string') {
    fail('UNCONFIRMED', 'edit invalid');
  }
  updated.id = targetId;
  if (typeof base.actor === 'string') updated.actor = base.actor;
  if (typeof base.createdAt === 'string') updated.createdAt = base.createdAt;
  updated.status = 'draft';
  return { updatedDraft: updated };
}