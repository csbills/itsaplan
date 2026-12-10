import { Elysia } from 'elysia';
import { setActionExtensions } from '#modules/actions/extensions';
import { setAgentBuild } from '#modules/agents/core/agent-build';
import { setCopySections } from '#modules/projects/copy-extension';
import { setScopeKinds } from '#modules/sync/service';
import { onProjectEvent } from '#modules/webhooks/emit';
import { agentWorkflowRoutes } from './workflows';
import {
  attachWorkflowReviewTool,
  enqueueDueCronWorkflows,
  handleWorkflowProjectEvent,
} from './workflows/engine';
import { workflowActionExtension, workflowCopySection } from './workflows/extensions';

export const extensionRoutes = new Elysia({ name: 'extensions' }).use(agentWorkflowRoutes);

let removeEventListener: (() => void) | null = null;

export function registerExtensions(): () => void {
  if (!removeEventListener) {
    removeEventListener = onProjectEvent(handleWorkflowProjectEvent);
  }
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
    removeEventListener?.();
    removeEventListener = null;
    setAgentBuild();
    setActionExtensions();
    setCopySections();
    setScopeKinds();
  };
}

const CRON_POLL_MS = 30_000;
let backgroundStarted = false;

export function startExtensionBackgroundJobs(): void {
  if (backgroundStarted) return;
  backgroundStarted = true;

  const tick = async () => {
    try {
      await enqueueDueCronWorkflows();
    } catch (error) {
      console.error('[workflows] cron loop failed:', error);
    }
    setTimeout(tick, CRON_POLL_MS).unref();
  };
  void tick();
}
