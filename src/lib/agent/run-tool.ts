// Runs one Lectio tool for the MCP bridge in a context with a DOM (Firefox's
// background page, Chrome's offscreen document). Tool instances share fetched
// pages for a while, so a client's follow-up calls are quick.
import { freshLectioOwner } from '../lectio/client';
import { getItem } from '../storage';
import { createLectioTools, type LectioTools, type ToolResult } from './tools';

let cached: { schoolId: string; revision: string | undefined; at: number; tools: LectioTools } | null = null;

export async function runToolHere(name: string, args: Record<string, unknown>): Promise<ToolResult> {
  const settings = await getItem<{ school?: { id: string } | null }>('settings', {});
  const schoolId = settings.school?.id;
  if (!schoolId) return { ok: false, text: 'Fejl: Der er ikke valgt en skole i Lectiomizer endnu. Åbn Lectiomizer og vælg din skole.', label: 'Ingen skole' };
  const lease = await freshLectioOwner(schoolId);
  if (!cached || cached.revision !== lease?.revision || cached.schoolId !== schoolId || Date.now() - cached.at > 5 * 60_000) cached = { schoolId, revision: lease?.revision, at: Date.now(), tools: createLectioTools({ schoolId, links: 'absolute' }) };
  const result = await cached.tools.run(name, args && typeof args === 'object' ? args : {});
  await freshLectioOwner(schoolId, lease);
  return result;
}
