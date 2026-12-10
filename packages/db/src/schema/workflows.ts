import {
  boolean,
  index,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { user } from './auth';
import { agentRun, aiAgent, issue, issueType, label, project, projectColumn } from './app';

// Agent workflows: multi-step agent pipelines with triggers, review steps, and send-back
// fix rounds. Migrated through `drizzle-extensions/` under a separate migration table.

export const agentWorkflow = pgTable(
  'agent_workflow',
  {
    id: serial('id').primaryKey(),
    projectId: integer('project_id')
      .notNull()
      .references(() => project.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
    // 'active' | 'paused'
    status: text('status').notNull().default('active'),
    createdByUserId: text('created_by_user_id').references(() => user.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('agent_workflow_project_idx').on(t.projectId)],
);

export const agentWorkflowTrigger = pgTable(
  'agent_workflow_trigger',
  {
    id: serial('id').primaryKey(),
    workflowId: integer('workflow_id')
      .notNull()
      .references(() => agentWorkflow.id, { onDelete: 'cascade' }),
    position: integer('position').notNull().default(0),
    name: text('name').notNull().default(''),
    // 'manual' | 'status_entered' | 'issue_created' | 'label_added' | 'cron'
    type: text('type').notNull(),
    enabled: boolean('enabled').notNull().default(true),
    columnId: integer('column_id').references(() => projectColumn.id, { onDelete: 'set null' }),
    labelId: integer('label_id').references(() => label.id, { onDelete: 'set null' }),
    issueTypeId: integer('issue_type_id').references(() => issueType.id, { onDelete: 'set null' }),
    cron: text('cron'),
    nextRunAt: timestamp('next_run_at', { withTimezone: true }),
    lastTriggeredAt: timestamp('last_triggered_at', { withTimezone: true }),
    prompt: text('prompt').notNull().default(''),
    // Optional step key where this trigger enters the pipeline; null starts at the first step.
    entryStepKey: text('entry_step_key'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('agent_workflow_trigger_workflow_idx').on(t.workflowId, t.position),
    index('agent_workflow_trigger_cron_idx').on(t.type, t.enabled, t.nextRunAt),
  ],
);

export const agentWorkflowStep = pgTable(
  'agent_workflow_step',
  {
    id: serial('id').primaryKey(),
    workflowId: integer('workflow_id')
      .notNull()
      .references(() => agentWorkflow.id, { onDelete: 'cascade' }),
    stepKey: text('step_key').notNull(),
    position: integer('position').notNull(),
    name: text('name').notNull(),
    agentId: integer('agent_id')
      .notNull()
      .references(() => aiAgent.id, { onDelete: 'cascade' }),
    prompt: text('prompt').notNull().default(''),
    // 'worker' | 'reviewer'
    role: text('role').notNull().default('worker'),
    // Target step key when a reviewer sends work back; null sends back to the previous step.
    sendBackToStepKey: text('send_back_to_step_key'),
    maxRounds: integer('max_rounds').notNull().default(3),
    // 'fail' | 'continue'
    onMaxRounds: text('on_max_rounds').notNull().default('fail'),
    continueConversation: boolean('continue_conversation').notNull().default(true),
  },
  (t) => [
    uniqueIndex('agent_workflow_step_key_uidx').on(t.workflowId, t.stepKey),
    index('agent_workflow_step_pos_idx').on(t.workflowId, t.position),
  ],
);

export const agentWorkflowRun = pgTable(
  'agent_workflow_run',
  {
    id: serial('id').primaryKey(),
    workflowId: integer('workflow_id')
      .notNull()
      .references(() => agentWorkflow.id, { onDelete: 'cascade' }),
    projectId: integer('project_id')
      .notNull()
      .references(() => project.id, { onDelete: 'cascade' }),
    triggerId: integer('trigger_id').references(() => agentWorkflowTrigger.id, {
      onDelete: 'set null',
    }),
    // 'manual' | 'status_entered' | 'issue_created' | 'label_added' | 'cron' | 'action'
    triggerType: text('trigger_type').notNull(),
    triggerSummary: text('trigger_summary').notNull().default(''),
    issueId: integer('issue_id').references(() => issue.id, { onDelete: 'set null' }),
    startedByUserId: text('started_by_user_id').references(() => user.id, {
      onDelete: 'set null',
    }),
    requestedByUserId: text('requested_by_user_id').references(() => user.id, {
      onDelete: 'set null',
    }),
    // 'running' | 'completed' | 'failed' | 'canceled'
    status: text('status').notNull().default('running'),
    inputPrompt: text('input_prompt').notNull().default(''),
    currentStepKey: text('current_step_key'),
    currentRound: integer('current_round').notNull().default(1),
    error: text('error'),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('agent_workflow_run_workflow_idx').on(t.workflowId, t.id),
    index('agent_workflow_run_project_status_idx').on(t.projectId, t.status),
    index('agent_workflow_run_issue_idx').on(t.issueId),
  ],
);

export const agentWorkflowStepRun = pgTable(
  'agent_workflow_step_run',
  {
    id: serial('id').primaryKey(),
    workflowRunId: integer('workflow_run_id')
      .notNull()
      .references(() => agentWorkflowRun.id, { onDelete: 'cascade' }),
    stepId: integer('step_id').references(() => agentWorkflowStep.id, { onDelete: 'set null' }),
    stepKey: text('step_key').notNull(),
    stepName: text('step_name').notNull(),
    stepRole: text('step_role').notNull().default('worker'),
    agentId: integer('agent_id').references(() => aiAgent.id, { onDelete: 'set null' }),
    agentName: text('agent_name').notNull(),
    agentRunId: integer('agent_run_id').references(() => agentRun.id, { onDelete: 'set null' }),
    sequence: integer('sequence').notNull(),
    round: integer('round').notNull().default(1),
    // 'pending' | 'running' | 'completed' | 'sent_back' | 'failed' | 'canceled'
    status: text('status').notNull().default('pending'),
    taskPrompt: text('task_prompt').notNull().default(''),
    feedbackNotes: text('feedback_notes'),
    output: text('output'),
    // 'approve' | 'send_back' | null
    decision: text('decision'),
    decisionNotes: text('decision_notes'),
    sentBackToStepKey: text('sent_back_to_step_key'),
    inputTokens: integer('input_tokens'),
    outputTokens: integer('output_tokens'),
    error: text('error'),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
  },
  (t) => [
    index('agent_workflow_step_run_run_seq_idx').on(t.workflowRunId, t.sequence),
    index('agent_workflow_step_run_agent_run_idx').on(t.agentRunId),
  ],
);
