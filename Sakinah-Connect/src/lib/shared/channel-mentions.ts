// Shared mention parser for Team Space Channels. Used by the server (storage / fan-out) and tests.
// Flip CHANNEL_AT_ALL to "admin" later if @all should be Super Admin only.

export const CHANNEL_AT_ALL: "everyone" | "admin" = "everyone";

export type MentionPerson = { id: string; display_name: string };
export type MentionToken = { start: number; end: number; kind: "all" | "user"; label: string; member_id?: string };
export type ParsedMentions = { all: boolean; member_ids: string[]; tokens: MentionToken[] };

export function canUseAllMention(kind: string, isSuperAdmin: boolean): boolean {
  if (kind !== "channel") return false;
  if (CHANNEL_AT_ALL === "admin") return isSuperAdmin;
  return true;
}

/** Parse `@all` and `@Display Name` tokens. Longest name wins; `@allison` is not `@all`. */
export function parseMentions(body: string, people: MentionPerson[], opts: { allowAll: boolean }): ParsedMentions {
  const tokens: MentionToken[] = [];
  const memberIds: string[] = [];
  const seen = new Set<string>();
  const names = [...people].sort((a, b) => b.display_name.length - a.display_name.length || a.display_name.localeCompare(b.display_name));
  let i = 0;
  while (i < body.length) {
    if (body[i] !== "@") {
      i += 1;
      continue;
    }
    if (i > 0 && /[A-Za-z0-9_]/.test(body[i - 1]!)) {
      i += 1;
      continue;
    }
    if (opts.allowAll && /^@all(?:\b|[^A-Za-z0-9]|$)/i.test(body.slice(i))) {
      tokens.push({ start: i, end: i + 4, kind: "all", label: "@all" });
      i += 4;
      continue;
    }
    const rest = body.slice(i + 1);
    let hit: MentionToken | null = null;
    for (const p of names) {
      const n = p.display_name;
      if (!n || rest.length < n.length) continue;
      if (rest.slice(0, n.length).toLocaleLowerCase() !== n.toLocaleLowerCase()) continue;
      const after = rest[n.length];
      if (after && /[A-Za-z0-9]/.test(after)) continue;
      hit = { start: i, end: i + 1 + n.length, kind: "user", label: `@${n}`, member_id: p.id };
      break;
    }
    if (hit) {
      tokens.push(hit);
      if (hit.member_id && !seen.has(hit.member_id)) {
        seen.add(hit.member_id);
        memberIds.push(hit.member_id);
      }
      i = hit.end;
    } else {
      i += 1;
    }
  }
  return { all: tokens.some((t) => t.kind === "all"), member_ids: memberIds, tokens };
}
