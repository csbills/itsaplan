import { Elysia } from 'elysia';
import { assertPermission } from '#shared/access';
import { authContext } from '#shared/auth-context';
import { guards } from '#shared/guards';
import { accessErrors, commonErrors } from '#shared/responses';
import { mcpTool } from '#mcp/generate';
import { SlackChannelResponse, updateSlackChannelBody } from './model';
import { getSlackChannel, updateSlackChannel } from './service';

// The channel gets issue data like a webhook does, so it is ruled by the webhooks permission.
export const slackChannelRoutes = new Elysia({
  name: 'slack-channel',
  detail: { tags: ['Slack Channel'] },
})
  .use(authContext)
  .use(guards)
  .get('/projects/:projectKey/slack-channel', ({ project }) => getSlackChannel(project.id), {
    permission: ['webhooks', 'read'],
    response: { 200: SlackChannelResponse, ...accessErrors },
    detail: {
      summary: "Get a project's Slack channel",
      description:
        'Read the Slack channel that gets a notice when an issue enters one of the chosen states.',
      ...mcpTool('get_slack_channel'),
    },
  })
  .put(
    '/projects/:projectKey/slack-channel',
    async ({ project, body, user }) => {
      await assertPermission(project.id, user, 'work_items', 'read');
      return updateSlackChannel(project.id, body);
    },
    {
      body: updateSlackChannelBody,
      permission: ['webhooks', 'edit'],
      response: { 200: SlackChannelResponse, ...commonErrors },
      detail: {
        summary: "Set a project's Slack channel",
        description:
          'Choose the Slack channel and the states that send a notice to it. An empty channel ' +
          'turns the notices off. The Slack app has to be in the channel. Also needs ' +
          'work_items read.',
        ...mcpTool('set_slack_channel'),
      },
    },
  );
