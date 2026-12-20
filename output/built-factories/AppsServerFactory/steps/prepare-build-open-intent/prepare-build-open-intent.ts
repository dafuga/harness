type AnyRecord = Record<string, unknown>;

const intentCache = new Map<string, AnyRecord>();
const intentFingerprints = new Map<string, string>();

function isRecord(value: unknown): value is AnyRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function pickValue(source: AnyRecord, keys: string[]): unknown {
  for (let i = 0; i < keys.length; i++) {
    const value = source[keys[i]];
    if (value !== undefined) return value;
  }
  return undefined;
}

function pickString(source: AnyRecord, keys: string[]): string | undefined {
  const value = pickValue(source, keys);
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed === "" ? undefined : trimmed;
  }
  if (typeof value === "number" && isFinite(value)) return String(value);
  return undefined;
}

function toBool(value: unknown): boolean | undefined {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") {
    if (value === 1) return true;
    if (value === 0) return false;
    return undefined;
  }
  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();
    if (normalized === "true" || normalized === "yes" || normalized === "1") return true;
    if (normalized === "false" || normalized === "no" || normalized === "0") return false;
  }
  return undefined;
}

function boolFrom(source: AnyRecord, keys: string[]): boolean | undefined {
  for (let i = 0; i < keys.length; i++) {
    const result = toBool(source[keys[i]]);
    if (result !== undefined) return result;
  }
  return undefined;
}

function fail(code: string, message: string, extra?: AnyRecord): never {
  const error = new Error(message) as Error & AnyRecord;
  error["code"] = code;
  if (extra !== undefined) {
    const keys = Object.keys(extra);
    for (let i = 0; i < keys.length; i++) error[keys[i]] = extra[keys[i]];
  }
  throw error;
}

function normalizeVersion(value: string): string {
  const trimmed = value.trim();
  const first = trimmed.charAt(0);
  if (first === "v" || first === "V") return trimmed.slice(1);
  return trimmed;
}

function startsWithDigit(value: string): boolean {
  const first = value.trim().charAt(0);
  return first >= "0" && first <= "9";
}

function versionParts(value: string): number[] | undefined {
  const clean = normalizeVersion(value).split("-")[0].split("+")[0];
  const rawParts = clean.split(".");
  const parts: number[] = [];
  for (let i = 0; i < rawParts.length; i++) {
    const parsed = Number(rawParts[i]);
    if (!isFinite(parsed)) return undefined;
    parts.push(parsed);
  }
  while (parts.length < 3) parts.push(0);
  return parts;
}

function compareVersions(left: string, right: string): number {
  const a = versionParts(left);
  const b = versionParts(right);
  if (!a || !b) return 0;
  for (let i = 0; i < 3; i++) {
    if (a[i] < b[i]) return -1;
    if (a[i] > b[i]) return 1;
  }
  return 0;
}

function revisionKey(value: unknown): string | undefined {
  if (typeof value === "number" && isFinite(value)) return String(value);
  if (typeof value !== "string") return undefined;
  let text = value.trim();
  if (text === "") return undefined;
  if (text.length >= 2 && text.charAt(0) === '"' && text.charAt(text.length - 1) === '"') text = text.slice(1, -1);
  if (text.length >= 2 && text.charAt(0) === "'" && text.charAt(text.length - 1) === "'") text = text.slice(1, -1);
  const lowered = text.toLowerCase();
  const prefixes = ["revision-", "revision_", "revision:", "revision ", "rev-", "rev_", "rev:", "rev "];
  for (let i = 0; i < prefixes.length; i++) {
    if (lowered.indexOf(prefixes[i]) === 0) {
      text = text.slice(prefixes[i].length);
      break;
    }
  }
  text = text.trim();
  if (text === "") return undefined;
  const numeric = Number(text);
  if (isFinite(numeric) && text.charAt(0) >= "0" && text.charAt(0) <= "9") return String(numeric);
  return text.toLowerCase();
}

function unavailableReason(build: AnyRecord): string | undefined {
  if (boolFrom(build, ["openable", "isOpenable", "canOpen", "is_openable", "availableToOpen"]) === false) return "build is not openable";
  if (boolFrom(build, ["shownInHub", "showInHub", "isShownInHub", "shown_in_hub", "show_in_hub", "visibleInHub", "isVisibleInHub", "listedInHub", "hubVisible", "inHub"]) === false) return "build is not shown in hub";
  if (boolFrom(build, ["published", "isPublished"]) === false) return "build is not published";
  const status = pickString(build, ["status", "state", "releaseStatus"]);
  if (status !== undefined) {
    const normalized = status.trim().toLowerCase();
    if (["draft", "unpublished", "pending", "unreleased", "hidden", "private", "archived", "deleted"].indexOf(normalized) >= 0) return "build is not published";
  }
  if (boolFrom(build, ["environmentMatches", "environmentMatch"]) === false) return "build environment does not match";
  const matching = build["matchingEnvironments"];
  if (Array.isArray(matching) && matching.length === 0 && build["environments"] !== undefined) return "build environment does not match";
  if (boolFrom(build, ["available", "isAvailable"]) === false) return "build is not available";
  if (boolFrom(build, ["deleted", "isDeleted", "archived", "isArchived"]) === true) return "build is not available";
  return undefined;
}

function approvalStatusApproved(value: string): boolean {
  const normalized = value.trim().toLowerCase();
  return ["approved", "granted", "complete", "completed", "ok", "satisfied"].indexOf(normalized) >= 0;
}

function approvalStatusBlocked(value: string): boolean {
  const normalized = value.trim().toLowerCase();
  return ["required", "pending", "pending_approval", "pending-approval", "awaiting_approval", "awaiting-approval", "awaiting approval", "not_approved", "not-approved", "not approved", "missing", "needed", "needs_approval", "needs-approval", "needs approval", "unapproved"].indexOf(normalized) >= 0;
}

function approvalBlocked(sources: AnyRecord[]): boolean {
  for (let s = 0; s < sources.length; s++) {
    const source = sources[s];
    let approved = boolFrom(source, ["productionApproved", "isProductionApproved", "hasProductionApproval", "productionApprovalGranted", "approvedForProduction"]);
    let statusText = pickString(source, ["productionApprovalStatus", "approvalStatus"]);
    let requiredFlag = boolFrom(source, ["productionApprovalRequired", "requiresProductionApproval", "productionApprovalNeeded", "requiresApprovalForProduction", "approvalRequiredForProduction", "needsProductionApproval"]);
    const nestedRaw = pickValue(source, ["productionApproval", "approval"]);
    if (isRecord(nestedRaw)) {
      if (approved === undefined) approved = boolFrom(nestedRaw, ["approved", "granted", "productionApproved", "isApproved"]);
      if (statusText === undefined) statusText = pickString(nestedRaw, ["status", "state"]);
      if (requiredFlag === undefined) requiredFlag = boolFrom(nestedRaw, ["required", "isRequired", "productionApprovalRequired", "needsApproval"]);
    } else if (typeof nestedRaw === "string") {
      if (statusText === undefined) statusText = nestedRaw;
    } else if (typeof nestedRaw === "boolean") {
      if (approved === undefined) approved = nestedRaw;
    }
    if (statusText !== undefined && approvalStatusApproved(statusText)) approved = true;
    if (requiredFlag === true && approved !== true) return true;
    if (statusText !== undefined && approvalStatusBlocked(statusText) && approved !== true) return true;
    if (boolFrom(source, ["productionApproved", "isProductionApproved", "hasProductionApproval"]) === false) {
      const environment = pickString(source, ["environment", "env"]);
      const environments = source["environments"];
      let inProduction = environment === "production";
      if (Array.isArray(environments) && environments.indexOf("production") >= 0) inProduction = true;
      if (typeof environments === "string" && environments === "production") inProduction = true;
      if (inProduction && !(statusText !== undefined && approvalStatusApproved(statusText))) return true;
    }
  }
  return false;
}

export async function executePrepareBuildOpenIntent(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const root: AnyRecord = isRecord(input) ? input : {};
  const nested: AnyRecord = isRecord(root["input"]) ? root["input"] : isRecord(root["payload"]) ? root["payload"] : {};
  const getInput = (keys: string[]): unknown => {
    const fromRoot = pickValue(root, keys);
    if (fromRoot !== undefined) return fromRoot;
    return pickValue(nested, keys);
  };
  const scopedRaw = getInput(["scoped-project", "scopedProject", "scoped_project", "project"]);
  let scoped: AnyRecord | undefined;
  if (typeof scopedRaw === "string") {
    const trimmed = scopedRaw.trim();
    if (trimmed !== "") scoped = { id: trimmed, slug: trimmed };
  } else if (typeof scopedRaw === "number" && isFinite(scopedRaw)) {
    scoped = { id: String(scopedRaw) };
  } else if (Array.isArray(scopedRaw)) {
    const first = scopedRaw[0];
    if (isRecord(first)) scoped = first;
  } else if (isRecord(scopedRaw)) {
    scoped = scopedRaw;
  }
  if (!scoped || Object.keys(scoped).length === 0) fail("PROJECT_NOT_FOUND", "Scoped project is missing.");
  if (boolFrom(scoped, ["found", "exists"]) === false || boolFrom(scoped, ["notFound", "not_found", "isMissing"]) === true) fail("PROJECT_NOT_FOUND", "Scoped project was not found.");
  const scopedStatus = pickString(scoped, ["status", "state"]);
  if (scopedStatus !== undefined && ["not_found", "not-found", "missing", "not found"].indexOf(scopedStatus.trim().toLowerCase()) >= 0) fail("PROJECT_NOT_FOUND", "Scoped project was not found.");
  const versionRaw = getInput(["version-to-open", "versionToOpen", "version_to_open", "targetVersion", "openVersion", "version"]);
  let versionObj: AnyRecord = {};
  let versionText: string | undefined;
  if (isRecord(versionRaw)) {
    versionObj = versionRaw;
    versionText = pickString(versionObj, ["version", "newVersion", "targetVersion", "buildVersion", "value", "name", "toOpen"]);
  } else if (Array.isArray(versionRaw)) {
    const first = versionRaw[0];
    if (isRecord(first)) {
      versionObj = first;
      versionText = pickString(versionObj, ["version", "newVersion", "targetVersion", "buildVersion", "value", "name", "toOpen"]);
    } else if (typeof first === "string" || typeof first === "number") {
      versionText = String(first);
    }
  } else if (typeof versionRaw === "string" || typeof versionRaw === "number") {
    versionText = String(versionRaw);
  }
  if (!versionText || !startsWithDigit(versionText)) fail("NEW_VERSION_DOES_NOT_START", "Version to open must exist and start with a digit.");
  const targetVersion = normalizeVersion(versionText);
  if (boolFrom(scoped, ["authorized", "isAuthorized"]) === false) fail("PRODUCTION_APPROVAL_REQUIRED", "Scoped project is not authorized for this open action.");
  const approvalSources: AnyRecord[] = [scoped, versionObj, root, nested];
  if (approvalBlocked(approvalSources)) fail("PRODUCTION_APPROVAL_REQUIRED", "Production approval is required before opening this build.");
  let buildsRaw = getInput(["build-list", "buildList", "build_list", "builds", "availableBuilds"]);
  let buildListRaw: unknown[] | undefined;
  if (Array.isArray(buildsRaw)) {
    buildListRaw = buildsRaw;
  } else if (isRecord(buildsRaw)) {
    const arr = pickValue(buildsRaw, ["builds", "items", "data", "results", "list"]);
    if (Array.isArray(arr)) buildListRaw = arr;
    else if (pickString(buildsRaw, ["version", "buildVersion"]) !== undefined) buildListRaw = [buildsRaw];
  }
  if (!buildListRaw) fail("BUILD_NOT_FOUND", "Build list is missing.");
  const builds: AnyRecord[] = [];
  for (let i = 0; i < buildListRaw.length; i++) {
    const entry = buildListRaw[i];
    if (isRecord(entry)) builds.push(entry);
    else if (typeof entry === "string" && entry.trim() !== "") builds.push({ version: entry });
    else if (typeof entry === "number" && isFinite(entry)) builds.push({ version: String(entry) });
  }
  const scopedIds = new Set<string>();
  const scopedIdKeys = ["id", "projectId", "project_id", "slug", "projectSlug", "project_slug", "key"];
  for (let i = 0; i < scopedIdKeys.length; i++) {
    const scopedId = pickString(scoped, [scopedIdKeys[i]]);
    if (scopedId !== undefined) scopedIds.add(scopedId.trim().toLowerCase());
  }
  const inScopeBuilds: AnyRecord[] = [];
  for (let i = 0; i < builds.length; i++) {
    const build = builds[i];
    const buildIds = new Set<string>();
    const buildIdKeys = ["projectId", "project_id", "slug", "projectSlug", "project_slug", "project"];
    for (let j = 0; j < buildIdKeys.length; j++) {
      const buildProjectId = pickString(build, [buildIdKeys[j]]);
      if (buildProjectId !== undefined) buildIds.add(buildProjectId.trim().toLowerCase());
    }
    let disjoint = false;
    if (scopedIds.size > 0 && buildIds.size > 0) {
      disjoint = true;
      buildIds.forEach(function (id: string) { if (scopedIds.has(id)) disjoint = false; });
    }
    if (!disjoint) inScopeBuilds.push(build);
  }
  let matched: AnyRecord | undefined;
  let matchedVersionText: string | undefined;
  for (let i = 0; i < inScopeBuilds.length; i++) {
    const candidate = inScopeBuilds[i];
    const candidateVersion = pickString(candidate, ["version", "buildVersion", "name", "tag"]);
    if (candidateVersion !== undefined && normalizeVersion(candidateVersion) === targetVersion) {
      matched = candidate;
      matchedVersionText = candidateVersion;
      break;
    }
  }
  if (!matched) {
    const availableVersions: string[] = [];
    for (let i = 0; i < inScopeBuilds.length; i++) {
      const availableVersion = pickString(inScopeBuilds[i], ["version", "buildVersion"]);
      if (availableVersion !== undefined) availableVersions.push(availableVersion);
    }
    fail("BUILD_NOT_FOUND", "Build for version " + targetVersion + " was not found in the build list.", { availableVersions: availableVersions });
  }
  const reason = unavailableReason(matched);
  if (reason !== undefined) {
    let nearestVersion: string | undefined;
    let nearestBuildId: string | undefined;
    let bestDistance = 0;
    let hasBest = false;
    const targetParts = versionParts(targetVersion);
    for (let i = 0; i < inScopeBuilds.length; i++) {
      const candidate = inScopeBuilds[i];
      if (unavailableReason(candidate) !== undefined) continue;
      const candidateVersion = pickString(candidate, ["version", "buildVersion", "name", "tag"]);
      if (candidateVersion === undefined) continue;
      if (normalizeVersion(candidateVersion) === targetVersion) continue;
      const candidateParts = versionParts(candidateVersion);
      if (!candidateParts || !targetParts) continue;
      const distance = Math.abs(candidateParts[0] - targetParts[0]) * 1000000 + Math.abs(candidateParts[1] - targetParts[1]) * 1000 + Math.abs(candidateParts[2] - targetParts[2]);
      let isBetter = false;
      if (!hasBest) isBetter = true;
      else if (distance < bestDistance) isBetter = true;
      else if (distance === bestDistance && nearestVersion !== undefined) {
        const candidateBelow = compareVersions(candidateVersion, targetVersion) <= 0;
        const nearestBelow = compareVersions(nearestVersion, targetVersion) <= 0;
        if (candidateBelow && !nearestBelow) isBetter = true;
      }
      if (isBetter) {
        hasBest = true;
        bestDistance = distance;
        nearestVersion = candidateVersion;
        nearestBuildId = pickString(candidate, ["buildId", "build_id", "id"]);
      }
    }
    const extra: AnyRecord = { nearestOpenableVersion: nearestVersion === undefined ? null : nearestVersion };
    if (nearestBuildId !== undefined) extra["nearestOpenableBuildId"] = nearestBuildId;
    fail("BUILD_UNAVAILABLE", "Build " + targetVersion + " is unavailable: " + reason + ".", extra);
  }
  const idempotencyRaw = getInput(["idempotencyKey", "idempotency-key", "idempotency_key"]);
  const idempotencyKey = pickString(versionObj, ["idempotencyKey", "idempotency_key", "idempotency-key", "idempotency"]) ?? pickString(scoped, ["idempotencyKey", "idempotency_key", "idempotency-key"]) ?? (typeof idempotencyRaw === "string" && idempotencyRaw.trim() !== "" ? idempotencyRaw.trim() : typeof idempotencyRaw === "number" && isFinite(idempotencyRaw) ? String(idempotencyRaw) : undefined);
  const projectIdForIntent = pickString(scoped, ["projectId", "project_id", "id"]) ?? pickString(matched, ["projectId", "project_id"]) ?? pickString(scoped, ["slug", "projectSlug"]);
  const slugForIntent = pickString(scoped, ["slug", "projectSlug", "project_slug"]) ?? pickString(matched, ["slug", "projectSlug"]) ?? projectIdForIntent;
  const projectRef = slugForIntent ?? projectIdForIntent ?? "project";
  const fingerprint = projectRef.toLowerCase() + ":" + targetVersion;
  if (idempotencyKey !== undefined) {
    const seenFingerprint = intentFingerprints.get(idempotencyKey);
    if (seenFingerprint !== undefined) {
      if (seenFingerprint === fingerprint) {
        const cached = intentCache.get(idempotencyKey);
        if (cached !== undefined) return { ["build-open-intent"]: { ...cached } };
      }
      fail("REVISION_CONFLICT", "Idempotency key was already used for a different open intent.");
    }
  }
  let currentRevisionRaw = pickValue(scoped, ["currentRevision", "revision", "projectRevision", "revisionNumber", "current_revision"]);
  if (currentRevisionRaw === undefined) currentRevisionRaw = pickValue(versionObj, ["currentRevision"]);
  if (currentRevisionRaw === undefined) currentRevisionRaw = pickValue(root, ["currentRevision"]);
  let expectedRevisionRaw = pickValue(versionObj, ["expectedRevision", "baseRevision", "expected_revision", "revision", "projectRevision", "ifMatch"]);
  if (expectedRevisionRaw === undefined) expectedRevisionRaw = pickValue(scoped, ["expectedRevision", "baseRevision"]);
  if (expectedRevisionRaw === undefined) expectedRevisionRaw = getInput(["expectedRevision", "expected-revision", "baseRevision"]);
  const currentKey = revisionKey(currentRevisionRaw);
  const expectedKey = revisionKey(expectedRevisionRaw);
  if (currentKey !== undefined && expectedKey !== undefined && currentKey !== expectedKey) {
    fail("REVISION_CONFLICT", "Expected revision " + expectedKey + " does not match current revision " + currentKey + ".", { currentRevision: currentRevisionRaw, expectedRevision: expectedRevisionRaw });
  }
  const canonicalVersion = matchedVersionText ?? targetVersion;
  const buildId = pickString(matched, ["buildId", "build_id", "id"]);
  const commitSha = pickString(matched, ["commitSha", "commit_sha", "sha", "commit"]);
  const publishedAt = pickString(matched, ["publishedAt", "published_at", "createdAt", "timestamp"]);
  const commitMessage = pickString(matched, ["commitMessage", "commit_message", "message"]);
  let environmentsRaw = pickValue(matched, ["environments"]);
  if (environmentsRaw === undefined) environmentsRaw = pickValue(matched, ["matchingEnvironments"]);
  if (environmentsRaw === undefined) environmentsRaw = pickValue(scoped, ["environments"]);
  const endpointPath = "/api/projects/" + encodeURIComponent(projectRef) + "/apps/builds/" + encodeURIComponent(canonicalVersion) + "/open";
  const intent: AnyRecord = {
    action: "open-build",
    authorized: true,
    buildId: buildId,
    buildVersion: canonicalVersion,
    commit: commitSha,
    commitSha: commitSha,
    endpoint: endpointPath,
    id: buildId,
    method: "POST",
    openable: true,
    path: endpointPath,
    project: projectRef,
    projectId: projectIdForIntent,
    projectSlug: slugForIntent,
    published: true,
    shownInHub: true,
    slug: slugForIntent,
    type: "build-open-intent",
    url: endpointPath,
    version: canonicalVersion
  };
  if (commitMessage !== undefined) intent["commitMessage"] = commitMessage;
  if (publishedAt !== undefined) intent["publishedAt"] = publishedAt;
  if (environmentsRaw !== undefined) intent["environments"] = environmentsRaw;
  if (idempotencyKey !== undefined) intent["idempotencyKey"] = idempotencyKey;
  if (currentRevisionRaw !== undefined) intent["revision"] = currentRevisionRaw;
  if (expectedRevisionRaw !== undefined) intent["expectedRevision"] = expectedRevisionRaw;
  const cleanedIntent: AnyRecord = {};
  const intentKeys = Object.keys(intent);
  for (let i = 0; i < intentKeys.length; i++) {
    if (intent[intentKeys[i]] !== undefined) cleanedIntent[intentKeys[i]] = intent[intentKeys[i]];
  }
  if (idempotencyKey !== undefined) {
    intentCache.set(idempotencyKey, { ...cleanedIntent });
    intentFingerprints.set(idempotencyKey, fingerprint);
  }
  return { ["build-open-intent"]: cleanedIntent };
}
