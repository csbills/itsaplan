import { describe, expect, it } from 'bun:test';
import {
  buildStepPrompt,
  parseReviewDecision,
  resolveSendBackTarget,
  validateWorkflowSteps,
  validateWorkflowTriggers,
} from '../../review';

describe('validateWorkflowSteps', () => {
  it('accepts a worker followed by a reviewer sending back to step 1', () => {
    const err = validateWorkflowSteps([
      { stepKey: 'implement', name: 'Implement', agentId: 1, role: 'worker' },
      {
        stepKey: 'review',
        name: 'Review',
        agentId: 2,
        role: 'reviewer',
        sendBackToStepKey: 'implement',
        maxRounds: 3,
      },
    ]);
    expect(err).toBeNull();
  });

  it('rejects empty step lists and duplicate step keys', () => {
    expect(validateWorkflowSteps([])).toContain('at least one step');
    expect(
      validateWorkflowSteps([
        { stepKey: 'step-1', name: 'One', agentId: 1 },
        { stepKey: 'step-1', name: 'Two', agentId: 2 },
      ]),
    ).toContain('Duplicate');
  });

  it('rejects a reviewer as the first step or sending back forward', () => {
    expect(
      validateWorkflowSteps([
        { stepKey: 'review', name: 'Review', agentId: 1, role: 'reviewer' },
      ]),
    ).toContain('cannot be the first step');

    expect(
      validateWorkflowSteps([
        { stepKey: 'step-1', name: 'One', agentId: 1, role: 'worker' },
        {
          stepKey: 'step-2',
          name: 'Review',
          agentId: 2,
          role: 'reviewer',
          sendBackToStepKey: 'step-3',
        },
        { stepKey: 'step-3', name: 'Three', agentId: 3, role: 'worker' },
      ]),
    ).toContain('earlier step');
  });
});

describe('validateWorkflowTriggers', () => {
  const stepKeys = new Set(['step-1', 'step-2']);

  it('checks required fields per trigger type and entryStepKey', () => {
    expect(validateWorkflowTriggers([{ type: 'manual' }], stepKeys)).toBeNull();
    expect(validateWorkflowTriggers([{ type: 'status_entered' }], stepKeys)).toContain(
      'status column',
    );
    expect(validateWorkflowTriggers([{ type: 'label_added' }], stepKeys)).toContain('label');
    expect(validateWorkflowTriggers([{ type: 'cron', cron: '' }], stepKeys)).toContain('cron');
    expect(
      validateWorkflowTriggers([{ type: 'manual', entryStepKey: 'missing' }], stepKeys),
    ).toContain('unknown step');
  });
});

describe('resolveSendBackTarget', () => {
  const steps = [
    { stepKey: 'a', position: 0 },
    { stepKey: 'b', position: 1 },
    { stepKey: 'c', position: 2 },
  ];

  it('uses explicit earlier target when configured and falls back to previous step', () => {
    expect(resolveSendBackTarget(steps, { ...steps[2]!, sendBackToStepKey: 'a' })?.stepKey).toBe(
      'a',
    );
    expect(resolveSendBackTarget(steps, { ...steps[2]!, sendBackToStepKey: null })?.stepKey).toBe(
      'b',
    );
  });
});

describe('parseReviewDecision', () => {
  it('parses SEND_BACK with trailing notes', () => {
    const res = parseReviewDecision(
      'Checked the diff.\n\n[WORKFLOW_DECISION: SEND_BACK]\nNotes: Add unit tests for edge cases.',
    );
    expect(res).toEqual({
      decision: 'send_back',
      notes: 'Add unit tests for edge cases.',
    });
  });

  it('uses text before marker when SEND_BACK has no trailing notes', () => {
    const res = parseReviewDecision('Missing null check in service.ts\n[WORKFLOW_DECISION: SEND_BACK]');
    expect(res).toEqual({
      decision: 'send_back',
      notes: 'Missing null check in service.ts',
    });
  });

  it('parses APPROVE and uses the last marker when multiple appear', () => {
    const res = parseReviewDecision(
      'Initially considered [WORKFLOW_DECISION: SEND_BACK] but tests pass.\n[WORKFLOW_DECISION: APPROVE]',
    );
    expect(res).toEqual({ decision: 'approve', notes: null });
  });

  it('defaults to approve when no marker is present', () => {
    expect(parseReviewDecision('Looks good to me!')).toEqual({ decision: 'approve', notes: null });
  });
});

describe('buildStepPrompt', () => {
  it('includes reviewer feedback notes and previous output', () => {
    const prompt = buildStepPrompt({
      workflowName: 'Ship feature',
      stepName: 'Implement',
      stepIndex: 0,
      totalSteps: 2,
      role: 'worker',
      round: 2,
      maxRounds: 3,
      triggerSummary: 'APP-1 entered "In Progress"',
      issueIdentifier: 'APP-1',
      issueTitle: 'Add workflow support',
      stepTask: 'Write the implementation',
      previousStepName: 'Review',
      previousOutput: 'Found a missing check',
      feedbackNotes: 'Handle empty array input',
      hasReviewTool: false,
    });
    expect(prompt).toContain('Correction round: 2');
    expect(prompt).toContain('Reviewer feedback (round 2)');
    expect(prompt).toContain('Handle empty array input');
    expect(prompt).toContain('Output from previous step (Review)');
  });

  it('adds review instructions and tool guidance for internal reviewers', () => {
    const prompt = buildStepPrompt({
      workflowName: 'Ship feature',
      stepName: 'Code review',
      stepIndex: 1,
      totalSteps: 2,
      role: 'reviewer',
      round: 1,
      maxRounds: 3,
      triggerSummary: 'Manual run',
      stepTask: 'Check quality',
      sendBackTargetName: 'Implement',
      hasReviewTool: true,
    });
    expect(prompt).toContain('submit_workflow_review');
    expect(prompt).toContain('step "Implement"');
    expect(prompt).toContain('[WORKFLOW_DECISION: SEND_BACK]');
  });
});
