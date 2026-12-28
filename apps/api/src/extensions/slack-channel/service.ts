import {
  db,
  projectColumn,
  slackAppForProject,
  slackChannelNotice,
  slackChannelSetting,
} from '@repo/db';
import { and, desc, eq, inArray, ne } from 'drizzle-orm';
import { HttpError } from '#shared/lib';

export interface SlackChannelDTO {
  channelId: string | null;
  columnIds: number[];
  connected: boolean;
  lastError: string | null;
}

export async function getSlackChannel(projectId: number): Promise<SlackChannelDTO> {
  const [[setting], [latest], app] = await Promise.all([
    db.select().from(slackChannelSetting).where(eq(slackChannelSetting.projectId, projectId)),
    db
      .select({ lastError: slackChannelNotice.lastError })
      .from(slackChannelNotice)
      .where(
        and(eq(slackChannelNotice.projectId, projectId), ne(slackChannelNotice.status, 'skipped')),
      )
      .orderBy(desc(slackChannelNotice.id))
      .limit(1),
    slackAppForProject(projectId),
  ]);
  return {
    channelId: setting?.channelId ?? null,
    // A deleted state stays in the stored list.
    columnIds: await projectColumnIds(projectId, setting?.columnIds ?? []),
    connected: app !== null,
    lastError: latest?.lastError ?? null,
  };
}

export async function updateSlackChannel(
  projectId: number,
  input: { channel: string; columnIds: number[] },
): Promise<SlackChannelDTO> {
  if (!input.channel.trim()) {
    await db.delete(slackChannelSetting).where(eq(slackChannelSetting.projectId, projectId));
    return getSlackChannel(projectId);
  }
  const channelId = parseChannelId(input.channel);
  if (!channelId) throw new HttpError(400, 'Enter a Slack channel id or a link to the channel');
  const known = await projectColumnIds(projectId, input.columnIds);
  if (known.length !== input.columnIds.length) {
    throw new HttpError(400, 'Select states of this project');
  }
  const values = { channelId, columnIds: input.columnIds };
  await db
    .insert(slackChannelSetting)
    .values({ projectId, ...values })
    .onConflictDoUpdate({ target: slackChannelSetting.projectId, set: values });
  return getSlackChannel(projectId);
}

// Takes C0123ABCD and https://acme.slack.com/archives/C0123ABCD. A person's id is refused:
// Slack would open a direct message with it.
export function parseChannelId(value: string): string | null {
  const trimmed = value.trim();
  const id = /^https:\/\/[\w.-]+\.slack\.com\/archives\/([^/?#]+)/.exec(trimmed)?.[1] ?? trimmed;
  return /^[CG][A-Z0-9]{8,}$/.test(id) ? id : null;
}

async function projectColumnIds(projectId: number, ids: number[]): Promise<number[]> {
  if (ids.length === 0) return [];
  const rows = await db
    .select({ id: projectColumn.id })
    .from(projectColumn)
    .where(and(eq(projectColumn.projectId, projectId), inArray(projectColumn.id, ids)))
    .orderBy(projectColumn.position);
  return rows.map((row) => row.id);
}
