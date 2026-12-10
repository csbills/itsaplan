import { Elysia, t } from 'elysia';
import { authContext } from '#shared/auth-context';
import { guards } from '#shared/guards';
import { requireUser } from '#shared/access';
import { noContent } from '#shared/http';
import { HttpError } from '#shared/lib';
import { paginate } from '#shared/pagination';
import { accessErrors, commonErrors, errors } from '#shared/responses';
import { mcpTool } from '#mcp/generate';
import {
  WorkflowOptionResponse,
  WorkflowResponse,
  WorkflowRunDetailResponse,
  WorkflowRunPageResponse,
  createWorkflowBody,
  runWorkflowBody,
  updateWorkflowBody,
  workflowPageQuery,
  workflowParams,
  workflowRunParams,
} from './model';
import {
  cancelWorkflowRun,
  createWorkflow,
  deleteWorkflow,
  getWorkflow,
  getWorkflowRun,
  listWorkflowOptions,
  listWorkflowRuns,
  listWorkflows,
  updateWorkflow,
} from './service';
import { startWorkflowRun } from './engine';

export const agentWorkflowRoutes = new Elysia({
  name: 'agent-workflows',
  detail: { tags: ['Agent Workflows'] },
})
  .use(authContext)
  .use(guards)
  .get(
    '/projects/:projectKey/agent-workflows',
    ({ project }) => listWorkflows(project.id),
    {
      permission: ['agent_schedules', 'read'],
      response: { 200: t.Array(WorkflowResponse), ...accessErrors },
      detail: {
        summary: 'List agent workflows',
        description:
          "List the project's multi-step agent workflows with their triggers, steps, and latest run status.",
        ...mcpTool('list_agent_workflows'),
      },
    },
  )
  .get(
    '/projects/:projectKey/agent-workflows/options',
    ({ project }) => listWorkflowOptions(project.id),
    {
      permission: ['agent_schedules', 'read'],
      response: { 200: t.Array(WorkflowOptionResponse), ...accessErrors },
      detail: {
        summary: 'List agent workflow options',
        description: 'List the project workflows for pickers (actions, selectors).',
      },
    },
  )
  .get(
    '/projects/:projectKey/agent-workflows/:workflowId',
    async ({ project, params }) => {
      const workflow = await getWorkflow(project.id, params.workflowId);
      if (!workflow) throw new HttpError(404, 'Workflow not found');
      return workflow;
    },
    {
      params: workflowParams,
      permission: ['agent_schedules', 'read'],
      response: { 200: WorkflowResponse, ...accessErrors },
      detail: {
        summary: 'Get an agent workflow',
        description: 'Read one agent workflow with its triggers and steps.',
        ...mcpTool('get_agent_workflow'),
      },
    },
  )
  .post(
    '/projects/:projectKey/agent-workflows',
    async ({ project, body, user, set }) => {
      const created = await createWorkflow(project.id, project.teamId, requireUser(user).id, body);
      set.status = 201;
      return created;
    },
    {
      body: createWorkflowBody,
      permission: ['agent_schedules', 'create'],
      response: { 201: WorkflowResponse, ...commonErrors },
      detail: {
        summary: 'Create an agent workflow',
        description:
          'Create a multi-step agent workflow with triggers, worker steps, and optional reviewer send-back loops.',
        ...mcpTool('create_agent_workflow'),
      },
    },
  )
  .patch(
    '/projects/:projectKey/agent-workflows/:workflowId',
    async ({ project, params, body, user }) => {
      const updated = await updateWorkflow(
        project.id,
        project.teamId,
        params.workflowId,
        requireUser(user).id,
        body,
      );
      if (!updated) throw new HttpError(404, 'Workflow not found');
      return updated;
    },
    {
      params: workflowParams,
      body: updateWorkflowBody,
      permission: ['agent_schedules', 'edit'],
      response: { 200: WorkflowResponse, ...commonErrors },
      detail: {
        summary: 'Update an agent workflow',
        description: 'Update a workflow name, description, status, triggers, or steps.',
        ...mcpTool('update_agent_workflow'),
      },
    },
  )
  .delete(
    '/projects/:projectKey/agent-workflows/:workflowId',
    async ({ project, params, user }) => {
      const deleted = await deleteWorkflow(project.id, params.workflowId, requireUser(user).id);
      if (!deleted) throw new HttpError(404, 'Workflow not found');
      return noContent();
    },
    {
      params: workflowParams,
      permission: ['agent_schedules', 'delete'],
      response: { 204: t.Void(), ...accessErrors },
      detail: {
        summary: 'Delete an agent workflow',
        description: 'Cancel any running executions and delete the workflow.',
        ...mcpTool('delete_agent_workflow'),
      },
    },
  )
  .post(
    '/projects/:projectKey/agent-workflows/:workflowId/run',
    async ({ project, params, body, user, set }) => {
      const caller = requireUser(user);
      const started = await startWorkflowRun({
        projectId: project.id,
        workflowId: params.workflowId,
        triggerId: body.triggerId ?? null,
        triggerType: 'manual',
        triggerSummary: `Manual run by ${caller.name}`,
        issueId: body.issueId ?? null,
        inputPrompt: body.prompt ?? '',
        actorUserId: caller.id,
        manual: true,
      });
      const detail = await getWorkflowRun(project.id, params.workflowId, started.id);
      if (!detail) throw new HttpError(404, 'Workflow run not found');
      set.status = 202;
      return detail;
    },
    {
      params: workflowParams,
      body: runWorkflowBody,
      permission: ['agent_schedules', 'edit'],
      response: { 202: WorkflowRunDetailResponse, ...commonErrors, ...errors(409) },
      detail: {
        summary: 'Start an agent workflow run',
        description:
          'Start a workflow manually, optionally attached to a project issue and/or extra task input.',
        ...mcpTool('run_agent_workflow'),
      },
    },
  )
  .get(
    '/projects/:projectKey/agent-workflows/:workflowId/runs',
    async ({ project, params, query }) => {
      const workflow = await getWorkflow(project.id, params.workflowId);
      if (!workflow) throw new HttpError(404, 'Workflow not found');
      return paginate(query, (window) => listWorkflowRuns(project.id, params.workflowId, window));
    },
    {
      params: workflowParams,
      query: workflowPageQuery,
      permission: ['agent_schedules', 'read'],
      response: { 200: WorkflowRunPageResponse, ...accessErrors },
      detail: {
        summary: 'List agent workflow runs',
        description: 'List runs of an agent workflow, newest first.',
        ...mcpTool('list_agent_workflow_runs'),
      },
    },
  )
  .get(
    '/projects/:projectKey/agent-workflows/:workflowId/runs/:runId',
    async ({ project, params }) => {
      const run = await getWorkflowRun(project.id, params.workflowId, params.runId);
      if (!run) throw new HttpError(404, 'Workflow run not found');
      return run;
    },
    {
      params: workflowRunParams,
      permission: ['agent_schedules', 'read'],
      response: { 200: WorkflowRunDetailResponse, ...accessErrors },
      detail: {
        summary: 'Get an agent workflow run',
        description: 'Read one workflow run with every step execution, round, feedback note, and output.',
        ...mcpTool('get_agent_workflow_run'),
      },
    },
  )
  .post(
    '/projects/:projectKey/agent-workflows/:workflowId/runs/:runId/cancel',
    async ({ project, params, user }) => {
      const canceled = await cancelWorkflowRun(
        project.id,
        params.workflowId,
        params.runId,
        requireUser(user).id,
      );
      if (!canceled) throw new HttpError(404, 'Workflow run not found');
      return canceled;
    },
    {
      params: workflowRunParams,
      permission: ['agent_schedules', 'edit'],
      response: { 200: WorkflowRunDetailResponse, ...accessErrors },
      detail: {
        summary: 'Cancel an agent workflow run',
        description: 'Cancel a running workflow and its active agent step.',
        ...mcpTool('cancel_agent_workflow_run'),
      },
    },
  );
