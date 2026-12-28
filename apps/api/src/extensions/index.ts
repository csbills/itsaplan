import { Elysia } from 'elysia';
import { setActionExtensions } from '#modules/actions/extensions';
import { setAgentBuild } from '#modules/agents/core/agent-build';
import { setCopySections } from '#modules/projects/copy-extension';
import { setScopeKinds } from '#modules/sync/service';
import { onProjectEvent } from '#modules/webhooks/emit';
import { setWebhookEvents } from '#modules/webhooks/service';
import { slackChannelRoutes } from './slack-channel';
import {
  queueSlackNotices,
  sendDueSlackNotices,
  SLACK_NOTICE_EVENT,
} from './slack-channel/notices';
import { agentWorkflowRoutes } from './workflows';
import {
  attachWorkflowReviewTool,
  enqueueDueCronWorkflows,
  handleWorkflowProjectEvent,
} from './workflows/engine';
import { workflowActionExtension, workflowCopySection } from './workflows/extensions';

export const extensionRoutes = new Elysia({ name: 'extensions' })
  .use(agentWorkflowRoutes)
  .use(slackChannelRoutes);

let removeEventListeners: (() => void)[] = [];

export function registerExtensions(): () => void {
  if (removeEventListeners.length === 0) {
    removeEventListeners = [handleWorkflowProjectEvent, queueSlackNotices].map(onProjectEvent);
  }
  setWebhookEvents([SLACK_NOTICE_EVENT]);
  setAgentBuild(attachWorkflowReviewTool);
  setActionExtensions([workflowActionExtension]);
  setCopySections([workflowCopySection]);
  setScopeKinds({
    workflows: {
      key: (projectId) => `workflows:${projectId}`,
      resource: 'agent_schedules',
    },
  });

  return () => {
    for (const remove of removeEventListeners) remove();
    removeEventListeners = [];
    setWebhookEvents();
    setAgentBuild();
    setActionExtensions();
    setCopySections();
    setScopeKinds();
  };
}

const CRON_POLL_MS = 30_000;
const SLACK_NOTICE_POLL_MS = 3_000;
let backgroundStarted = false;

export function startExtensionBackgroundJobs(): void {
  if (backgroundStarted) return;
  backgroundStarted = true;
  repeat('workflows', enqueueDueCronWorkflows, CRON_POLL_MS);
  repeat('slack-channel', sendDueSlackNotices, SLACK_NOTICE_POLL_MS);
}

function repeat(name: string, job: () => Promise<unknown>, pollMs: number): void {
  const tick = async () => {
    try {
      await job();
    } catch (error) {
      console.error(`[${name}] loop failed:`, error);
    }
    setTimeout(tick, pollMs).unref();
  };
  void tick();
}
