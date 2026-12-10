// Pure workflow validation, prompt building, and review decision parsing.
// Kept free of @repo/db so unit tests run without a database.

export type WorkflowTriggerType =
  | 'manual'
  | 'status_entered'
  | 'issue_created'
  | 'label_added'
  | 'cron';

export type WorkflowStepRole = 'worker' | 'reviewer';
export type WorkflowMaxRoundsBehavior = 'fail' | 'continue';
export type ReviewDecisionKind = 'approve' | 'send_back';

export interface StepDraft {
  stepKey: string;
  name: string;
  agentId: number;
  prompt?: string;
  role?: WorkflowStepRole;
  sendBackToStepKey?: string | null;
  maxRounds?: number;
  onMaxRounds?: WorkflowMaxRoundsBehavior;
  continueConversation?: boolean;
}

export interface TriggerDraft {
  name?: string;
  type: WorkflowTriggerType;
  enabled?: boolean;
  columnId?: number | null;
  labelId?: number | null;
  issueTypeId?: number | null;
  cron?: string | null;
  prompt?: string;
  entryStepKey?: string | null;
}

export interface ReviewDecision {
  decision: ReviewDecisionKind;
  notes: string | null;
}

const STEP_KEY_PATTERN = /^[a-z0-9][a-z0-9_-]{0,63}$/i;
const MAX_PREVIOUS_OUTPUT_CHARS = 24_000;
const MAX_STEPS = 20;
const MAX_TRIGGERS = 10;

// Validates step ordering, unique keys, and reviewer send-back targets (which must point
// to an earlier step so the workflow never loops forward or to itself).
export function validateWorkflowSteps(steps: StepDraft[]): string | null {
  if (steps.length === 0) return 'Add at least one step to the workflow';
  if (steps.length > MAX_STEPS) return `A workflow can have at most ${MAX_STEPS} steps`;

  const seenKeys = new Map<string, number>();
  for (let i = 0; i < steps.length; i++) {
    const step = steps[i]!;
    const key = step.stepKey.trim();
    if (!STEP_KEY_PATTERN.test(key)) {
      return `Invalid step key "${step.stepKey}"`;
    }
    if (seenKeys.has(key)) {
      return `Duplicate step key "${key}"`;
    }
    if (!step.name.trim()) {
      return `Step ${i + 1} needs a name`;
    }
    seenKeys.set(key, i);

    const role = step.role ?? 'worker';
    if (role === 'reviewer') {
      if (i === 0) {
        return `Reviewer step "${step.name.trim()}" cannot be the first step`;
      }
      if (step.sendBackToStepKey != null && step.sendBackToStepKey.trim() !== '') {
        const targetIndex = seenKeys.get(step.sendBackToStepKey.trim());
        if (targetIndex === undefined || targetIndex >= i) {
          return `Reviewer step "${step.name.trim()}" must send work back to an earlier step`;
        }
      }
      const maxRounds = step.maxRounds ?? 3;
      if (!Number.isInteger(maxRounds) || maxRounds < 1 || maxRounds > 10) {
        return `Step "${step.name.trim()}" max rounds must be between 1 and 10`;
      }
    }
  }
  return null;
}

export function validateWorkflowTriggers(
  triggers: TriggerDraft[],
  stepKeys: Set<string>,
): string | null {
  if (triggers.length > MAX_TRIGGERS) {
    return `A workflow can have at most ${MAX_TRIGGERS} triggers`;
  }
  for (let i = 0; i < triggers.length; i++) {
    const trigger = triggers[i]!;
    if (trigger.type === 'status_entered' && !trigger.columnId) {
      return `Trigger ${i + 1} needs a status column`;
    }
    if (trigger.type === 'label_added' && !trigger.labelId) {
      return `Trigger ${i + 1} needs a label`;
    }
    if (trigger.type === 'cron' && !trigger.cron?.trim()) {
      return `Trigger ${i + 1} needs a cron expression`;
    }
    if (trigger.entryStepKey && !stepKeys.has(trigger.entryStepKey)) {
      return `Trigger ${i + 1} points to an unknown step "${trigger.entryStepKey}"`;
    }
  }
  return null;
}

export function resolveSendBackTarget<T extends { stepKey: string; position: number }>(
  steps: T[],
  reviewerStep: T & { sendBackToStepKey: string | null },
): T | null {
  const ordered = [...steps].sort((a, b) => a.position - b.position);
  const currentIdx = ordered.findIndex((s) => s.stepKey === reviewerStep.stepKey);
  if (currentIdx <= 0) return null;
  if (reviewerStep.sendBackToStepKey) {
    const targetIdx = ordered.findIndex((s) => s.stepKey === reviewerStep.sendBackToStepKey);
    if (targetIdx >= 0 && targetIdx < currentIdx) return ordered[targetIdx]!;
  }
  return ordered[currentIdx - 1] ?? null;
}

// Parses the structured verdict marker written by an agent at the end of a review step.
// Supports both `[WORKFLOW_DECISION: SEND_BACK]` and `[WORKFLOW_DECISION: APPROVE]`.
// When no marker is present, defaults to `approve` so a run does not stall indefinitely.
export function parseReviewDecision(output: string): ReviewDecision {
  const text = output.trim();
  if (!text) return { decision: 'approve', notes: null };

  const pattern = /\[WORKFLOW_DECISION:\s*(APPROVE|SEND_BACK)\]/gi;
  let lastMatch: RegExpExecArray | null = null;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text)) !== null) {
    lastMatch = match;
  }

  if (!lastMatch) return { decision: 'approve', notes: null };

  const rawDecision = lastMatch[1]!.toUpperCase();
  const afterMarker = text.slice(lastMatch.index + lastMatch[0].length).trim();
  const cleanedNotes = afterMarker.replace(/^notes?\s*:\s*/i, '').trim();

  if (rawDecision === 'SEND_BACK') {
    const beforeMarker = text.slice(0, lastMatch.index).trim();
    const notes = cleanedNotes || beforeMarker || 'Changes requested by reviewer.';
    return { decision: 'send_back', notes };
  }

  return { decision: 'approve', notes: cleanedNotes || null };
}

export function buildStepPrompt(input: {
  workflowName: string;
  stepName: string;
  stepIndex: number;
  totalSteps: number;
  role: WorkflowStepRole;
  round: number;
  maxRounds: number;
  triggerSummary: string;
  issueIdentifier?: string | null;
  issueTitle?: string | null;
  workflowInputPrompt?: string;
  stepTask: string;
  previousStepName?: string | null;
  previousOutput?: string | null;
  feedbackNotes?: string | null;
  sendBackTargetName?: string | null;
  hasReviewTool: boolean;
}): string {
  const sections: string[] = [];

  const headerLines = [
    `Workflow "${input.workflowName}" — Step ${input.stepIndex + 1} of ${input.totalSteps}: ${input.stepName}`,
  ];
  if (input.round > 1) {
    headerLines.push(`Correction round: ${input.round}`);
  }
  if (input.issueIdentifier) {
    headerLines.push(
      `Work item: ${input.issueIdentifier}${input.issueTitle ? ` "${input.issueTitle}"` : ''}`,
    );
  }
  if (input.triggerSummary) {
    headerLines.push(`Trigger: ${input.triggerSummary}`);
  }
  sections.push(headerLines.join('\n'));

  if (input.workflowInputPrompt?.trim()) {
    sections.push(`## Trigger input\n${input.workflowInputPrompt.trim()}`);
  }

  const task = input.stepTask.trim();
  sections.push(
    `## Your task\n${task || 'Carry out this step based on the context and previous output.'}`,
  );

  if (input.feedbackNotes?.trim()) {
    sections.push(
      `## Reviewer feedback (round ${input.round})\n` +
        'Your previous work was sent back for changes. Address every point below:\n\n' +
        input.feedbackNotes.trim(),
    );
  }

  if (input.previousOutput?.trim()) {
    const trimmed = input.previousOutput.trim();
    const truncated =
      trimmed.length > MAX_PREVIOUS_OUTPUT_CHARS
        ? `${trimmed.slice(0, MAX_PREVIOUS_OUTPUT_CHARS)}\n\n… (truncated)`
        : trimmed;
    const label = input.previousStepName
      ? `## Output from previous step (${input.previousStepName})`
      : '## Output from previous step';
    sections.push(`${label}\n${truncated}`);
  }

  if (input.role === 'reviewer') {
    const target = input.sendBackTargetName
      ? `step "${input.sendBackTargetName}"`
      : 'the previous step';
    const remaining = Math.max(0, input.maxRounds - input.round);
    const lines = [
      '## Review instructions',
      `You are reviewing the work produced before this step (review round ${input.round} of ${input.maxRounds}, ${remaining} correction round(s) remaining).`,
      `Decide whether to approve and move forward, or send the work back to ${target} with clear, actionable notes.`,
    ];
    if (input.hasReviewTool) {
      lines.push(
        'Call the `submit_workflow_review` tool with `decision: "approve"` or `decision: "send_back"` and concise `notes` explaining what must change.',
      );
    }
    lines.push(
      'Also end your final response with one of these exact lines:',
      '[WORKFLOW_DECISION: APPROVE]',
      'or',
      '[WORKFLOW_DECISION: SEND_BACK]',
      'followed by the specific changes needed.',
    );
    sections.push(lines.join('\n'));
  }

  return sections.join('\n\n');
}
