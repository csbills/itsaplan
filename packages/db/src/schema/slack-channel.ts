import { sql } from 'drizzle-orm';
import { index, integer, jsonb, pgTable, serial, text, timestamp } from 'drizzle-orm/pg-core';
import { issue, project } from './app';

// The Slack channel a project's notices go to and the states that send one.
export const slackChannelSetting = pgTable('slack_channel_setting', {
  projectId: integer('project_id')
    .primaryKey()
    .references(() => project.id, { onDelete: 'cascade' }),
  channelId: text('channel_id').notNull(),
  columnIds: integer('column_ids').array().notNull(),
});

// Queue of channel notices, one row per time an issue enters a chosen state. A sent row is
// kept: the issue's next notice in the same channel answers its message.
export const slackChannelNotice = pgTable(
  'slack_channel_notice',
  {
    id: serial('id').primaryKey(),
    projectId: integer('project_id')
      .notNull()
      .references(() => project.id, { onDelete: 'cascade' }),
    issueId: integer('issue_id')
      .notNull()
      .references(() => issue.id, { onDelete: 'cascade' }),
    channelId: text('channel_id').notNull(),
    columnId: integer('column_id').notNull(),
    // The ActivityActor that moved the issue, for the webhook event.
    actor: jsonb('actor'),
    // 'pending' | 'sent' | 'failed' | 'skipped'
    status: text('status').notNull().default('pending'),
    // Slack's id of the message, and of the message whose thread it is in.
    ts: text('ts'),
    threadTs: text('thread_ts'),
    attempts: integer('attempts').notNull().default(0),
    nextAttemptAt: timestamp('next_attempt_at', { withTimezone: true }).notNull().defaultNow(),
    lastError: text('last_error'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('slack_channel_notice_due_idx')
      .on(t.nextAttemptAt)
      .where(sql`${t.status} = 'pending'`),
    index('slack_channel_notice_issue_idx').on(t.issueId, t.channelId),
    index('slack_channel_notice_project_idx').on(t.projectId, t.id),
  ],
);
