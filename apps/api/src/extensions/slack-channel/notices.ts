import {
  db,
  issueDevelopmentLink,
  slackAppForProject,
  slackChannelNotice,
  slackChannelSetting,
  user,
  userSlackAccount,
} from '@repo/db';
import { and, eq, isNotNull, sql } from 'drizzle-orm';
import type { ActivityActor } from '#modules/issues/activity';
import { getIssue } from '#modules/issues/service';
import { issuePayloads } from '#modules/issues/webhook-payload';
import { emitExtensionWebhookEvent, type ProjectEvent } from '#modules/webhooks/emit';
import { CORE_WEBHOOK_EVENTS } from '#modules/webhooks/events';
import type { WebhookEventDefinition } from '#modules/webhooks/service';
import { noticeText, type NoticePullRequest } from './message';

const MAX_ATTEMPTS = 5;
// Longer than one Slack call, so a notice is claimed again only after its sender died.
const LEASE_SECONDS = 60;
const POST_TIMEOUT_MS = 15_000;

const SLACK_TRANSIENT = new Set([
  'ratelimited',
  'internal_error',
  'fatal_error',
  'service_unavailable',
  'request_timeout',
]);

// Sent once a notice is posted, so a receiver can answer in its thread. A notice Slack
// refused sends the event too, with no message: what the receiver does with the issue does not
// depend on Slack.
export const SLACK_NOTICE_EVENT: WebhookEventDefinition = {
  event: 'issue.slack_notice',
  group: 'issue',
  action: 'update',
  type: 'Issue',
  example: {
    ...CORE_WEBHOOK_EVENTS['issue.state_changed'].example,
    pullRequests: [
      { repository: 'acme/web', number: 318, url: 'https://github.com/acme/web/pull/318' },
    ],
    slackMessage: {
      channelId: 'C0123ABCD',
      ts: '1768472647.512000',
      threadTs: '1768472647.512000',
    },
  },
};

type NoticeRow = typeof slackChannelNotice.$inferSelect;
type IssuePayload = Awaited<ReturnType<typeof issuePayloads>>[number];

// Queues a notice for every issue of the event that entered a chosen state.
export async function queueSlackNotices(event: ProjectEvent): Promise<void> {
  if (event.type !== 'issue.state_changed' && event.type !== 'issue.created') return;
  const [setting] = await db
    .select()
    .from(slackChannelSetting)
    .where(eq(slackChannelSetting.projectId, event.projectId));
  if (!setting) return;
  const issues = ((await event.load()) as IssuePayload[]).filter((one) =>
    setting.columnIds.includes(one.columnId),
  );
  if (issues.length === 0) return;
  await db.insert(slackChannelNotice).values(
    issues.map((one) => ({
      projectId: event.projectId,
      issueId: one.id,
      channelId: setting.channelId,
      columnId: one.columnId,
      actor: event.actor ?? null,
    })),
  );
}

// Sends the notices that are due, oldest first. FOR UPDATE SKIP LOCKED lets several api
// replicas run it at once.
export async function sendDueSlackNotices(): Promise<void> {
  for (let row = await claimNotice(); row; row = await claimNotice()) await sendNotice(row);
}

async function claimNotice(): Promise<NoticeRow | undefined> {
  const [row] = await db
    .update(slackChannelNotice)
    .set({
      attempts: sql`${slackChannelNotice.attempts} + 1`,
      nextAttemptAt: sql`now() + make_interval(secs => ${LEASE_SECONDS})`,
    })
    .where(
      eq(
        slackChannelNotice.id,
        sql`(
          SELECT id FROM slack_channel_notice
          WHERE status = 'pending' AND next_attempt_at <= now()
          ORDER BY next_attempt_at, id
          FOR UPDATE SKIP LOCKED
          LIMIT 1
        )`,
      ),
    )
    .returning();
  return row;
}

async function sendNotice(row: NoticeRow): Promise<void> {
  const current = await getIssue(row.issueId);
  if (!current || current.columnId !== row.columnId || current.archivedAt) {
    await updateNotice(row.id, { status: 'skipped' });
    return;
  }
  const [payload] = await issuePayloads([current]);
  const pullRequests = await openPullRequests(row.issueId);

  let { ts, threadTs } = row;
  let error: string | null = null;
  // A row with a message was posted by a sender that died before the event.
  if (!ts) {
    const root = await threadRoot(row.issueId, row.channelId);
    const posted = await postNotice(row, payload!, pullRequests, root);
    if (posted.ok) {
      ts = posted.ts;
      threadTs = root ?? posted.ts;
      await updateNotice(row.id, { ts, threadTs, lastError: null });
    } else if (posted.retryable && row.attempts < MAX_ATTEMPTS) {
      await updateNotice(row.id, {
        lastError: posted.error,
        nextAttemptAt: new Date(Date.now() + 5_000 * 2 ** (row.attempts - 1)),
      });
      return;
    } else {
      error = posted.error;
    }
  }

  const slackMessage = ts ? { channelId: row.channelId, ts, threadTs } : null;
  await emitExtensionWebhookEvent(
    row.projectId,
    SLACK_NOTICE_EVENT.event,
    async () => [{ ...payload, pullRequests, slackMessage }],
    row.actor as ActivityActor,
  );
  await updateNotice(row.id, { status: ts ? 'sent' : 'failed', lastError: error });
}

async function updateNotice(
  id: number,
  set: Partial<typeof slackChannelNotice.$inferInsert>,
): Promise<void> {
  await db.update(slackChannelNotice).set(set).where(eq(slackChannelNotice.id, id));
}

// The message that opened the issue's thread in the channel, so a second notice answers it.
async function threadRoot(issueId: number, channelId: string): Promise<string | null> {
  const [row] = await db
    .select({ threadTs: slackChannelNotice.threadTs })
    .from(slackChannelNotice)
    .where(
      and(
        eq(slackChannelNotice.issueId, issueId),
        eq(slackChannelNotice.channelId, channelId),
        isNotNull(slackChannelNotice.threadTs),
      ),
    )
    .orderBy(slackChannelNotice.id)
    .limit(1);
  return row?.threadTs ?? null;
}

async function openPullRequests(issueId: number): Promise<NoticePullRequest[]> {
  const rows = await db
    .select({
      repository: issueDevelopmentLink.repository,
      number: issueDevelopmentLink.number,
      url: issueDevelopmentLink.url,
    })
    .from(issueDevelopmentLink)
    .where(
      and(
        eq(issueDevelopmentLink.issueId, issueId),
        eq(issueDevelopmentLink.kind, 'pull_request'),
        eq(issueDevelopmentLink.state, 'open'),
      ),
    )
    .orderBy(issueDevelopmentLink.id);
  return rows.flatMap(({ repository, number, url }) =>
    number !== null && url ? [{ repository, number, url }] : [],
  );
}

type PostResult = { ok: true; ts: string } | { ok: false; retryable: boolean; error: string };

async function postNotice(
  row: NoticeRow,
  payload: IssuePayload,
  pullRequests: NoticePullRequest[],
  threadTs: string | null,
): Promise<PostResult> {
  const app = await slackAppForProject(row.projectId);
  if (!app) return { ok: false, retryable: false, error: 'slack_not_configured' };
  const text = noticeText({
    identifier: payload.identifier,
    title: payload.title,
    url: payload.url,
    state: payload.state?.name ?? '',
    labels: payload.labels.map((one) => one.name),
    pullRequests,
    person: await personOf(payload.createdByUserId ?? payload.assigneeUserId, app.slackTeamId),
  });
  try {
    const res = await fetch('https://slack.com/api/chat.postMessage', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${app.botToken}`,
        'content-type': 'application/json; charset=utf-8',
      },
      signal: AbortSignal.timeout(POST_TIMEOUT_MS),
      body: JSON.stringify({
        channel: row.channelId,
        text,
        ...(threadTs && { thread_ts: threadTs }),
        unfurl_links: false,
        unfurl_media: false,
      }),
    });
    if (!res.ok) {
      const retryable = res.status === 429 || res.status >= 500;
      return { ok: false, retryable, error: `http_${res.status}` };
    }
    const body = (await res.json()) as { ok?: boolean; ts?: string; error?: string };
    if (body.ok && body.ts) return { ok: true, ts: body.ts };
    const error = body.error ?? 'unknown_error';
    return { ok: false, retryable: SLACK_TRANSIENT.has(error), error };
  } catch {
    return { ok: false, retryable: true, error: 'slack_unreachable' };
  }
}

async function personOf(userId: string | null, slackTeamId: string) {
  if (!userId) return null;
  const [row] = await db
    .select({ name: user.name, slackUserId: userSlackAccount.slackUserId })
    .from(user)
    .leftJoin(
      userSlackAccount,
      and(eq(userSlackAccount.userId, user.id), eq(userSlackAccount.slackTeamId, slackTeamId)),
    )
    .where(eq(user.id, userId));
  return row ?? null;
}
