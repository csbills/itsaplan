import { agentWorkflow, agentWorkflowStep, agentWorkflowTrigger } from '@repo/db';
import { HttpError } from '#shared/lib';
import { assertPermission } from '#shared/access';
import type { ActionExtension } from '#modules/actions/extensions';
import { canTriggerAgent } from '#modules/agents/core/service';
import type { CopySection } from '#modules/projects/copy-extension';
import { nextCronRun } from '#modules/agents/schedules/cron';
import { getWorkflow, listWorkflows, type WorkflowDTO } from './service';
import { startWorkflowRun } from './engine';

interface WorkflowActionBlock {
  workflowId: number;
}

function parseWorkflowBlock(block: unknown): WorkflowActionBlock | null {
  if (!block || typeof block !== 'object') return null;
  const workflowId = (block as { workflowId?: unknown }).workflowId;
  if (typeof workflowId !== 'number' || !Number.isInteger(workflowId) || workflowId < 1) {
    return null;
  }
  return { workflowId };
}

// Lets a Project Action (one-click button on an issue) start an Agent Workflow on that issue.
export const workflowActionExtension: ActionExtension = {
  key: 'workflow',
  async validate(context, block) {
    const parsed = parseWorkflowBlock(block);
    if (!parsed) throw new HttpError(400, 'Select a workflow for this action');
    const wf = await getWorkflow(context.projectId, parsed.workflowId);
    if (!wf) throw new HttpError(400, 'Select a workflow from this project');
  },
  async offered(context, block) {
    const parsed = parseWorkflowBlock(block);
    if (!parsed) return false;
    try {
      await assertPermission(context.projectId, context.user, 'agent_schedules', 'read');
    } catch {
      return false;
    }
    const wf = await getWorkflow(context.projectId, parsed.workflowId);
    if (!wf || wf.status !== 'active' || wf.steps.length === 0) return false;
    for (const step of wf.steps) {
      if (!(await canTriggerAgent(step.agentId, context.user.id))) return false;
    }
    return true;
  },
  async check(context, block) {
    const parsed = parseWorkflowBlock(block);
    if (!parsed) throw new HttpError(400, 'Invalid workflow action configuration');
    const wf = await getWorkflow(context.projectId, parsed.workflowId);
    if (!wf) throw new HttpError(404, 'Workflow no longer exists');
    if (wf.status !== 'active') throw new HttpError(409, 'This workflow is paused');
    if (wf.steps.length === 0) throw new HttpError(400, 'This workflow has no steps');
    for (const step of wf.steps) {
      if (!(await canTriggerAgent(step.agentId, context.user.id))) {
        throw new HttpError(403, `Agent "${step.agentName}" only takes tasks from its owner`);
      }
    }
  },
  async run(context, block) {
    const parsed = parseWorkflowBlock(block);
    if (!parsed) throw new HttpError(400, 'Invalid workflow action configuration');
    await startWorkflowRun({
      projectId: context.projectId,
      workflowId: parsed.workflowId,
      triggerType: 'action',
      triggerSummary: `Action "${context.action.name}"`,
      issueId: context.issue.id,
      actorUserId: context.user.id,
      manual: true,
    });
  },
  copy(block, maps) {
    const parsed = parseWorkflowBlock(block);
    if (!parsed) return null;
    const copiedMap = maps.sections.workflows as Map<number, number> | undefined;
    const mappedId = copiedMap?.get(parsed.workflowId);
    return mappedId != null ? { workflowId: mappedId } : null;
  },
};

// Carries workflows over when copying a project inside the same team (where agents exist).
export const workflowCopySection: CopySection = {
  key: 'workflows',
  requires: ['states', 'labels', 'issueTypes'],
  template: false,
  async read(projectId) {
    return listWorkflows(projectId);
  },
  async apply(context, data) {
    const idMap = new Map<number, number>();
    if (!context.sameTeam || !Array.isArray(data)) return idMap;

    const workflows = data as WorkflowDTO[];
    for (const wf of workflows) {
      let allowed = true;
      for (const step of wf.steps) {
        if (!(await canTriggerAgent(step.agentId, context.ownerId))) {
          allowed = false;
          break;
        }
      }
      if (!allowed) continue;

      const [created] = await context.tx
        .insert(agentWorkflow)
        .values({
          projectId: context.projectId,
          name: wf.name,
          description: wf.description,
          status: wf.status,
          createdByUserId: context.ownerId,
        })
        .returning({ id: agentWorkflow.id });
      const newId = created!.id;
      idMap.set(wf.id, newId);

      if (wf.steps.length > 0) {
        await context.tx.insert(agentWorkflowStep).values(
          wf.steps.map((step, index) => ({
            workflowId: newId,
            stepKey: step.stepKey,
            position: index,
            name: step.name,
            agentId: step.agentId,
            prompt: step.prompt,
            role: step.role,
            sendBackToStepKey: step.sendBackToStepKey,
            maxRounds: step.maxRounds,
            onMaxRounds: step.onMaxRounds,
            continueConversation: step.continueConversation,
          })),
        );
      }

      if (wf.triggers.length > 0) {
        await context.tx.insert(agentWorkflowTrigger).values(
          wf.triggers.map((trigger, index) => {
            const mappedColumn =
              trigger.columnId != null ? (context.maps.column.get(trigger.columnId) ?? null) : null;
            const mappedLabel =
              trigger.labelId != null ? (context.maps.label.get(trigger.labelId) ?? null) : null;
            const mappedType =
              trigger.issueTypeId != null
                ? (context.maps.type.get(trigger.issueTypeId) ?? null)
                : null;
            let nextRunAt: Date | null = null;
            if (
              trigger.type === 'cron' &&
              trigger.cron &&
              trigger.enabled &&
              wf.status === 'active'
            ) {
              try {
                nextRunAt = nextCronRun(trigger.cron);
              } catch {
                nextRunAt = null;
              }
            }
            return {
              workflowId: newId,
              position: index,
              name: trigger.name,
              type: trigger.type,
              enabled: trigger.enabled,
              columnId: mappedColumn,
              labelId: mappedLabel,
              issueTypeId: mappedType,
              cron: trigger.cron,
              nextRunAt,
              prompt: trigger.prompt,
              entryStepKey: trigger.entryStepKey,
            };
          }),
        );
      }
    }

    return idMap;
  },
  contents(data) {
    if (!Array.isArray(data)) return [];
    return (data as WorkflowDTO[]).map((wf) => wf.name);
  },
};
