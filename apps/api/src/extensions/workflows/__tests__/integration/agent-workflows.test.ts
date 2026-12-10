import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { agentRun, db } from '@repo/db';
import { eq } from 'drizzle-orm';
import { markRunSuccess } from '#modules/agents/core/run-queue';
import { authedApi, createProject, type Api } from '#tests/helpers/app';
import { createAgent } from '#tests/helpers/agents';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { registerExtensions } from '../../../index';

let unregisterExtensions: (() => void) | null = null;

async function setupProjectWithAgents(): Promise<{
  api: Api;
  otherApi: Api;
  projectKey: string;
  columns: { id: number; name: string }[];
  workerAgentId: number;
  reviewerAgentId: number;
}> {
  const owner = await signUpTestUser();
  const other = await signUpTestUser();
  const api = authedApi(owner.cookie);
  const otherApi = authedApi(other.cookie);

  const created = (await createProject(api, { key: 'WFL', name: 'Workflow Project' })).data!;
  const detail = (await api.projects({ projectKey: created.ref }).get()).data!;

  const worker = (
    await createAgent(api, 'WFL', {
      name: 'Builder',
      username: 'builder',
      kind: 'external',
    })
  ).data!.agent;
  const reviewer = (
    await createAgent(api, 'WFL', {
      name: 'Reviewer',
      username: 'reviewer',
      kind: 'external',
    })
  ).data!.agent;

  return {
    api,
    otherApi,
    projectKey: created.ref,
    columns: detail.columns.map((c) => ({ id: c.id, name: c.name })),
    workerAgentId: worker.id,
    reviewerAgentId: reviewer.id,
  };
}

describe('agent workflows', () => {
  beforeEach(async () => {
    await resetDb();
    unregisterExtensions = registerExtensions();
  });

  afterEach(() => {
    unregisterExtensions?.();
    unregisterExtensions = null;
  });

  it('creates, updates, enforces access, and deletes a workflow', async () => {
    const { api, otherApi, projectKey, workerAgentId, reviewerAgentId } =
      await setupProjectWithAgents();

    const created = await api.projects({ projectKey })['agent-workflows'].post({
      name: 'Build and review',
      description: 'Two-step pipeline',
      triggers: [{ type: 'manual' }],
      steps: [
        { stepKey: 'build', name: 'Build', agentId: workerAgentId, prompt: 'Implement the task' },
        {
          stepKey: 'review',
          name: 'Review',
          agentId: reviewerAgentId,
          prompt: 'Verify the changes',
          role: 'reviewer',
          sendBackToStepKey: 'build',
          maxRounds: 2,
        },
      ],
    });
    expect(created.status).toBe(201);
    expect(created.data).toMatchObject({
      name: 'Build and review',
      status: 'active',
    });
    expect(created.data!.steps).toHaveLength(2);

    const wfId = created.data!.id;

    // Non-member cannot read the project's workflows.
    const forbidden = await otherApi.projects({ projectKey })['agent-workflows'].get();
    expect(forbidden.status).toBe(403);

    const patched = await api
      .projects({ projectKey })
      ['agent-workflows']({ workflowId: wfId })
      .patch({ status: 'paused', name: 'Build & review v2' });
    expect(patched.status).toBe(200);
    expect(patched.data).toMatchObject({ name: 'Build & review v2', status: 'paused' });

    const removed = await api
      .projects({ projectKey })
      ['agent-workflows']({ workflowId: wfId })
      .delete();
    expect(removed.status).toBe(204);
  });

  it('runs step 1 -> reviewer send-back -> round 2 -> reviewer approve -> completed', async () => {
    const { api, projectKey, workerAgentId, reviewerAgentId } = await setupProjectWithAgents();

    const wf = (
      await api.projects({ projectKey })['agent-workflows'].post({
        name: 'Review loop',
        triggers: [{ type: 'manual' }],
        steps: [
          {
            stepKey: 'impl',
            name: 'Implement',
            agentId: workerAgentId,
            prompt: 'Write the feature',
            continueConversation: true,
          },
          {
            stepKey: 'rev',
            name: 'Review',
            agentId: reviewerAgentId,
            prompt: 'Inspect the output',
            role: 'reviewer',
            sendBackToStepKey: 'impl',
            maxRounds: 3,
          },
        ],
      })
    ).data!;

    const started = await api
      .projects({ projectKey })
      ['agent-workflows']({ workflowId: wf.id })
      .run.post({ prompt: 'Add pagination' });
    expect(started.status).toBe(202);
    const runId = started.data!.id;
    expect(started.data!.steps).toHaveLength(1);
    const step1RunId = started.data!.steps[0]!.agentRunId!;

    // Step 1 finishes -> automatically queues Reviewer round 1.
    await markRunSuccess(step1RunId, 'Implemented v1', { inputTokens: 100, outputTokens: 50 });

    const afterStep1 = (
      await api
        .projects({ projectKey })
        ['agent-workflows']({ workflowId: wf.id })
        .runs({ runId })
        .get()
    ).data!;
    expect(afterStep1.status).toBe('running');
    expect(afterStep1.steps).toHaveLength(2);
    expect(afterStep1.steps[1]!.stepKey).toBe('rev');
    const review1RunId = afterStep1.steps[1]!.agentRunId!;

    // Reviewer sends work back with notes -> queues Implement round 2 with continuesThread = true.
    await markRunSuccess(
      review1RunId,
      'Needs error handling.\n[WORKFLOW_DECISION: SEND_BACK]\nAdd empty state handling.',
      { inputTokens: 80, outputTokens: 40 },
    );

    const afterSendBack = (
      await api
        .projects({ projectKey })
        ['agent-workflows']({ workflowId: wf.id })
        .runs({ runId })
        .get()
    ).data!;
    expect(afterSendBack.status).toBe('running');
    expect(afterSendBack.steps).toHaveLength(3);
    expect(afterSendBack.steps[1]!.status).toBe('sent_back');
    expect(afterSendBack.steps[2]).toMatchObject({
      stepKey: 'impl',
      round: 2,
      feedbackNotes: 'Add empty state handling.',
    });

    const step1Round2RunId = afterSendBack.steps[2]!.agentRunId!;
    const [round2AgentRun] = await db
      .select({ continuesThread: agentRun.continuesThread })
      .from(agentRun)
      .where(eq(agentRun.id, step1Round2RunId));
    expect(round2AgentRun?.continuesThread).toBe(true);

    // Implement round 2 finishes -> queues Reviewer round 2.
    await markRunSuccess(step1Round2RunId, 'Added empty state handling', {
      inputTokens: 120,
      outputTokens: 60,
    });

    const afterRound2 = (
      await api
        .projects({ projectKey })
        ['agent-workflows']({ workflowId: wf.id })
        .runs({ runId })
        .get()
    ).data!;
    expect(afterRound2.steps).toHaveLength(4);
    const review2RunId = afterRound2.steps[3]!.agentRunId!;

    // Reviewer approves -> workflow completes!
    await markRunSuccess(review2RunId, 'All checks pass.\n[WORKFLOW_DECISION: APPROVE]', {
      inputTokens: 90,
      outputTokens: 20,
    });

    const completed = (
      await api
        .projects({ projectKey })
        ['agent-workflows']({ workflowId: wf.id })
        .runs({ runId })
        .get()
    ).data!;
    expect(completed.status).toBe('completed');
    expect(completed.totalInputTokens).toBe(390);
    expect(completed.totalOutputTokens).toBe(170);
  });

  it('triggers automatically when an issue enters a configured status column and supports cancellation', async () => {
    const { api, projectKey, columns, workerAgentId } = await setupProjectWithAgents();
    const firstCol = columns[0]!;
    const targetCol = columns[1] ?? columns[0]!;

    const wf = (
      await api.projects({ projectKey })['agent-workflows'].post({
        name: 'Auto on status',
        triggers: [{ type: 'status_entered', columnId: targetCol.id }],
        steps: [
          { stepKey: 'triage', name: 'Triage', agentId: workerAgentId, prompt: 'Triage issue' },
        ],
      })
    ).data!;

    const createdIssue = (
      await api.projects({ projectKey }).issues.post({
        title: 'Test issue',
        columnId: firstCol.id,
      })
    ).data!;

    if (targetCol.id !== firstCol.id) {
      await api.issues({ issueId: createdIssue.id }).patch({ columnId: targetCol.id });
    }

    const runsPage = (
      await api.projects({ projectKey })['agent-workflows']({ workflowId: wf.id }).runs.get()
    ).data!;
    expect(runsPage.items.length).toBe(targetCol.id !== firstCol.id ? 1 : 0);

    if (runsPage.items[0]) {
      const runId = runsPage.items[0].id;
      const canceled = await api
        .projects({ projectKey })
        ['agent-workflows']({ workflowId: wf.id })
        .runs({ runId })
        .cancel.post();
      expect(canceled.status).toBe(200);
      expect(canceled.data!.status).toBe('canceled');
    }
  });
});
