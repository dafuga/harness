export async function executeProjectComments(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const fail = (code: string, message: string): never => {
    const err = new Error(message) as Error & { code: string };
    err.code = code;
    throw err;
  };
  const asRecord = (v: unknown): Record<string, any> | null =>
    v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, any>) : null;
  const strVal = (v: unknown): string | undefined => {
    if (typeof v === "string" && v.length > 0) return v;
    if (typeof v === "number") return String(v);
    const r = asRecord(v);
    if (r) {
      const keys = ["id", "partId", "pageId", "versionId", "value", "name"];
      for (const k of keys) {
        if (typeof r[k] === "string" && r[k].length > 0) return r[k];
      }
    }
    return undefined;
  };
  const fieldVal = (r: Record<string, any>, keys: string[]): string | undefined => {
    for (const k of keys) {
      const s = strVal(r[k]);
      if (s !== undefined) return s;
    }
    return undefined;
  };
  const listIds = (v: unknown): string[] => {
    if (!Array.isArray(v)) return [];
    const out: string[] = [];
    for (const item of v) {
      const s = strVal(item);
      if (s !== undefined) out.push(s);
    }
    return out;
  };
  if (!input || typeof input !== "object") fail("PROJECT_FORBIDDEN", "scoped-access is required");
  const root = input as Record<string, any>;
  const scopedAccess = asRecord(root["scoped-access"] ?? root.scopedAccess ?? root.scoped_access);
  if (!scopedAccess) fail("PROJECT_FORBIDDEN", "scoped-access is required");
  if (scopedAccess.authorized === false) return { comments: [], replies: [] };
  const scopeRec = asRecord(scopedAccess.scope);
  if (scopeRec && scopeRec.authorized === false) return { comments: [], replies: [] };
  if (typeof scopedAccess.revision === "string" && typeof scopedAccess.expectedRevision === "string" && scopedAccess.revision !== scopedAccess.expectedRevision) {
    fail("REVISION_CONFLICT", "revision does not match expectedRevision");
  }
  if (scopeRec) {
    const sp = fieldVal(scopeRec, ["projectId", "project_id", "project"]);
    const pp = fieldVal(scopedAccess, ["projectId", "project_id", "project"]);
    if (sp && pp && sp !== pp) fail("PROJECT_FORBIDDEN", "scope project does not match scoped project");
  }
  const commentsInput: unknown = root.comments;
  if (commentsInput === undefined || commentsInput === null) fail("PROJECT_FORBIDDEN", "comments is required");
  const versionPartsRaw: unknown = root["version-parts"] ?? root.versionParts ?? root.version_parts;
  if (versionPartsRaw === undefined || versionPartsRaw === null) fail("PROJECT_FORBIDDEN", "version-parts is required");
  let rawComments: unknown[] = [];
  let rawReplies: unknown[] = [];
  if (Array.isArray(commentsInput)) {
    rawComments = commentsInput;
  } else {
    const cr = asRecord(commentsInput);
    if (!cr) fail("PROJECT_FORBIDDEN", "comments is required");
    if (Array.isArray(cr.comments)) rawComments = cr.comments;
    if (Array.isArray(cr.replies)) rawReplies = cr.replies;
    if (rawComments.length === 0 && Array.isArray(cr.items)) rawComments = cr.items;
    if (rawComments.length === 0 && (typeof cr.id === "string" || typeof cr.body === "string")) rawComments = [cr];
  }
  const vpRec = asRecord(versionPartsRaw);
  const vpArray: unknown[] = Array.isArray(versionPartsRaw) ? versionPartsRaw : [];
  const pickSources: Record<string, any>[] = [];
  if (vpRec) {
    const cand: unknown[] = [vpRec.picked, vpRec.pickedPart, vpRec.selection, vpRec.selected, vpRec.current, vpRec.pick];
    for (const c of cand) {
      const rec = asRecord(c);
      if (rec) pickSources.push(rec);
    }
    pickSources.push(vpRec);
  }
  const pickFrom = (keys: string[]): string | undefined => {
    for (const src of pickSources) {
      const s = fieldVal(src, keys);
      if (s !== undefined) return s;
    }
    return undefined;
  };
  const pickPartId = pickFrom(["partId", "pickedPartId", "selectedPartId", "currentPartId", "part_id", "part"]);
  const pickPageId = pickFrom(["pageId", "pickedPageId", "selectedPageId", "currentPageId", "page_id", "page"]);
  const pickVersionId = pickFrom(["versionId", "pickedVersionId", "selectedVersionId", "currentVersionId", "version_id", "version"]);
  const allowedParts: string[] = vpRec ? listIds(vpRec.parts) : listIds(vpArray);
  const allowedPages: string[] = vpRec ? listIds(vpRec.pages) : [];
  const allowedVersions: string[] = vpRec ? listIds(vpRec.versions) : [];
  const projectId = fieldVal(scopedAccess, ["projectId", "project_id", "project"]);
  const matches = (item: unknown): boolean => {
    const r = asRecord(item);
    if (!r) return false;
    if (r.visible === false || r.hidden === true || r.deleted === true || r.isDeleted === true) return false;
    const p = fieldVal(r, ["partId", "part_id", "part"]);
    if (pickPartId && p && p !== pickPartId) return false;
    if (allowedParts.length > 0 && p && allowedParts.indexOf(p) === -1) return false;
    const pg = fieldVal(r, ["pageId", "page_id", "page"]);
    if (pickPageId && pg && pg !== pickPageId) return false;
    if (allowedPages.length > 0 && pg && allowedPages.indexOf(pg) === -1) return false;
    const vn = fieldVal(r, ["versionId", "version_id", "version"]);
    if (pickVersionId && vn && vn !== pickVersionId) return false;
    if (allowedVersions.length > 0 && vn && allowedVersions.indexOf(vn) === -1) return false;
    const pj = fieldVal(r, ["projectId", "project_id", "project"]);
    if (projectId && pj && pj !== projectId) return false;
    return true;
  };
  const commentsOut: Record<string, any>[] = [];
  const repliesOut: Record<string, any>[] = [];
  const collect = (item: unknown, forcedReply: boolean, depth: number): void => {
    if (depth > 5) return;
    const r = asRecord(item);
    if (!r) return;
    const nested: unknown[] = [];
    if (Array.isArray(r.replies)) nested.push(...r.replies);
    if (Array.isArray(r.replyList)) nested.push(...r.replyList);
    const isReply = forcedReply || typeof r.parentId === "string" || typeof r.parentCommentId === "string" || typeof r.replyTo === "string" || typeof r.inReplyTo === "string" || r.type === "reply" || r.kind === "reply";
    if (matches(item)) {
      const copy: Record<string, any> = { ...r };
      delete copy.replies;
      delete copy.replyList;
      if (isReply) repliesOut.push(copy);
      else commentsOut.push(copy);
    }
    for (const n of nested) collect(n, true, depth + 1);
  };
  for (const c of rawComments) collect(c, false, 0);
  for (const r of rawReplies) collect(r, true, 0);
  return { comments: commentsOut, replies: repliesOut };
}
