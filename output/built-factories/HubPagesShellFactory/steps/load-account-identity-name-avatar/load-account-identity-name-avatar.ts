export async function executeLoadAccountIdentityNameAvatar(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const malformed = (message: string): Error => {
    const error = new Error(message) as Error & { code: string };
    error.code = 'MALFORMED_REQUEST';
    return error;
  };
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw malformed('accountIdentityRequest is required');
  }
  let request: unknown = (input as Record<string, unknown>).accountIdentityRequest;
  if (request === undefined || request === null) {
    throw malformed('accountIdentityRequest is required');
  }
  if (typeof request === 'string') {
    try {
      request = JSON.parse(request);
    } catch {
      throw malformed('accountIdentityRequest is malformed');
    }
  }
  if (!request || typeof request !== 'object' || Array.isArray(request)) {
    throw malformed('accountIdentityRequest must be an object');
  }
  const asRecord = (value: unknown): Record<string, unknown> | null =>
    value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
  const stringValue = (value: unknown): string | null => {
    if (typeof value === 'string' && value.trim().length > 0) return value.trim();
    const rec = asRecord(value);
    if (rec) {
      for (const key of ['url', 'href', 'src', 'value']) {
        const nested = rec[key];
        if (typeof nested === 'string' && nested.trim().length > 0) return nested.trim();
      }
    }
    return null;
  };
  const pick = (rec: Record<string, unknown>, keys: string[]): string | null => {
    for (const key of keys) {
      const found = stringValue(rec[key]);
      if (found) return found;
    }
    return null;
  };
  const nameFrom = (rec: Record<string, unknown>): string | null => {
    const direct = pick(rec, ['name', 'displayName', 'display_name', 'fullName', 'full_name', 'userName', 'username']);
    if (direct) return direct;
    const first = stringValue(rec.firstName ?? rec.first_name);
    const last = stringValue(rec.lastName ?? rec.last_name);
    if (first || last) return [first, last].filter(Boolean).join(' ');
    return null;
  };
  const avatarFrom = (rec: Record<string, unknown>): string | null =>
    pick(rec, ['avatarUrl', 'avatar_url', 'avatarURL', 'avatar', 'profilePictureUrl', 'profilePicture', 'profileImageUrl', 'profileImage', 'picture', 'photoUrl', 'photo_url', 'photo', 'imageUrl', 'image_url', 'image']);
  const emailFrom = (rec: Record<string, unknown>): string | null =>
    pick(rec, ['email', 'emailAddress', 'email_address']);
  let foundName: string | null = null;
  let foundAvatar: string | null = null;
  let foundEmail: string | null = null;
  const queue: Array<{ rec: Record<string, unknown>; depth: number }> = [{ rec: request as Record<string, unknown>, depth: 0 }];
  const seen = new Set<unknown>();
  while (queue.length > 0) {
    const current = queue.shift() as { rec: Record<string, unknown>; depth: number };
    if (seen.has(current.rec)) continue;
    seen.add(current.rec);
    const name = nameFrom(current.rec);
    const avatar = avatarFrom(current.rec);
    const email = emailFrom(current.rec);
    if (name && avatar) {
      foundName = name;
      foundAvatar = avatar;
      foundEmail = email;
      break;
    }
    if (!foundName && name) foundName = name;
    if (!foundAvatar && avatar) foundAvatar = avatar;
    if (!foundEmail && email) foundEmail = email;
    if (current.depth < 8) {
      for (const value of Object.values(current.rec)) {
        const rec = asRecord(value);
        if (rec) queue.push({ rec, depth: current.depth + 1 });
        if (Array.isArray(value)) {
          for (const item of value) {
            const itemRec = asRecord(item);
            if (itemRec) queue.push({ rec: itemRec, depth: current.depth + 1 });
          }
        }
      }
    }
  }
  if (!foundName || !foundAvatar) {
    throw malformed('accountIdentityRequest must contain account name and avatar from the authorized /api/hub-home response');
  }
  const accountIdentityResponse: Record<string, unknown> = {
    name: foundName,
    displayName: foundName,
    avatarUrl: foundAvatar,
    avatar: foundAvatar,
  };
  if (foundEmail) accountIdentityResponse.email = foundEmail;
  return { accountIdentityResponse };
}
