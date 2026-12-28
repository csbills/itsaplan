import { t } from 'elysia';

export const updateSlackChannelBody = t.Object({
  // A channel id or a link to the channel. Empty turns the notices off.
  channel: t.String({ maxLength: 300 }),
  columnIds: t.Array(t.Integer({ minimum: 1 }), { maxItems: 100, uniqueItems: true }),
});

export const SlackChannelResponse = t.Object({
  channelId: t.Nullable(t.String()),
  columnIds: t.Array(t.Integer()),
  // Whether a Slack app serves the project's workspace.
  connected: t.Boolean(),
  // Why the project's newest notice was not posted; null when it was.
  lastError: t.Nullable(t.String()),
});
