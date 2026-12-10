'use client';

import { useState } from 'react';
import { Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ProjectAgent } from '@/lib/api/endpoints/agents';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import Modal, { useModalFullscreen } from '@/components/common/overlay/Modal';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import type {
  AgentWorkflow,
  AgentWorkflowInput,
  WorkflowStepInput,
  WorkflowTriggerInput,
} from '../workflows.api';
import WorkflowStepEditor from './WorkflowStepEditor';
import WorkflowTriggerEditor from './WorkflowTriggerEditor';

function nextStepKey(existing: WorkflowStepInput[]): string {
  const used = new Set(existing.map((s) => s.stepKey));
  for (let n = existing.length + 1; ; n++) {
    const candidate = `step-${n}`;
    if (!used.has(candidate)) return candidate;
  }
}

export default function WorkflowEditorDialog({
  project,
  agents,
  initial,
  saving,
  onSave,
  onClose,
}: {
  project: ProjectDetail;
  agents: ProjectAgent[];
  initial?: AgentWorkflow | null;
  saving: boolean;
  onSave: (input: AgentWorkflowInput) => Promise<void>;
  onClose: () => void;
}) {
  const t = useTranslations('workflows');
  const tCommon = useTranslations('common');
  const fs = useModalFullscreen();

  const [name, setName] = useState(initial?.name ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [triggers, setTriggers] = useState<WorkflowTriggerInput[]>(() =>
    initial && initial.triggers.length > 0
      ? initial.triggers.map((tr) => ({
          name: tr.name,
          type: tr.type,
          enabled: tr.enabled,
          columnId: tr.columnId,
          labelId: tr.labelId,
          issueTypeId: tr.issueTypeId,
          cron: tr.cron,
          prompt: tr.prompt,
          entryStepKey: tr.entryStepKey,
        }))
      : [{ type: 'manual', enabled: true }],
  );
  const [steps, setSteps] = useState<WorkflowStepInput[]>(() =>
    initial && initial.steps.length > 0
      ? initial.steps.map((s) => ({
          stepKey: s.stepKey,
          name: s.name,
          agentId: s.agentId,
          prompt: s.prompt,
          role: s.role,
          sendBackToStepKey: s.sendBackToStepKey,
          maxRounds: s.maxRounds,
          onMaxRounds: s.onMaxRounds,
          continueConversation: s.continueConversation,
        }))
      : [
          {
            stepKey: 'step-1',
            name: '',
            agentId: agents[0]?.id ?? 0,
            prompt: '',
            role: 'worker',
            maxRounds: 1,
            onMaxRounds: 'fail',
            continueConversation: true,
          },
        ],
  );

  const isValid =
    name.trim().length > 0 &&
    steps.length > 0 &&
    steps.every((s) => s.name.trim().length > 0 && s.agentId > 0) &&
    triggers.every((tr) => {
      if (tr.type === 'status_entered') return tr.columnId != null;
      if (tr.type === 'label_added') return tr.labelId != null;
      if (tr.type === 'cron') return Boolean(tr.cron?.trim());
      return true;
    });

  function moveStep(index: number, delta: -1 | 1) {
    const target = index + delta;
    if (target < 0 || target >= steps.length) return;
    const copy = [...steps];
    const [moved] = copy.splice(index, 1);
    copy.splice(target, 0, moved!);
    // Keep step-0 as worker and drop send-back targets that now point forward.
    const normalized = copy.map((step, idx) => {
      if (idx === 0 && step.role === 'reviewer') {
        return { ...step, role: 'worker' as const, sendBackToStepKey: null };
      }
      if (step.sendBackToStepKey) {
        const refIdx = copy.findIndex((s) => s.stepKey === step.sendBackToStepKey);
        if (refIdx < 0 || refIdx >= idx) {
          return { ...step, sendBackToStepKey: null };
        }
      }
      return step;
    });
    setSteps(normalized);
  }

  function removeStep(index: number) {
    const removedKey = steps[index]?.stepKey;
    const remaining = steps
      .filter((_, idx) => idx !== index)
      .map((step, idx) => ({
        ...step,
        role: idx === 0 && step.role === 'reviewer' ? ('worker' as const) : step.role,
        sendBackToStepKey:
          step.sendBackToStepKey === removedKey ? null : step.sendBackToStepKey,
      }));
    setSteps(remaining);
    setTriggers((prev) =>
      prev.map((tr) => (tr.entryStepKey === removedKey ? { ...tr, entryStepKey: null } : tr)),
    );
  }

  async function handleSubmit() {
    if (!isValid) return;
    await onSave({
      name: name.trim(),
      description: description.trim(),
      status: initial?.status ?? 'active',
      triggers,
      steps,
    });
  }

  return (
    <Modal
      title={initial ? t('editWorkflow') : t('createWorkflow')}
      scope={project.project.key}
      wide="xl"
      fullscreen={fs.fullscreen}
      onToggleFullscreen={fs.onToggleFullscreen}
      onClose={onClose}
    >
      <div className="space-y-5 overflow-y-auto pe-1">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="wf-name">{t('nameLabel')}</Label>
            <Input
              id="wf-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t('namePlaceholder')}
              maxLength={120}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="wf-desc">{t('descriptionLabel')}</Label>
            <Input
              id="wf-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={t('descriptionPlaceholder')}
              maxLength={2000}
            />
          </div>
        </div>

        <Separator />

        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
              {t('triggersHeading')}
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 gap-1 text-xs"
              disabled={triggers.length >= 10}
              onClick={() =>
                setTriggers((prev) => [
                  ...prev,
                  {
                    type: 'status_entered',
                    enabled: true,
                    columnId: project.columns[0]?.id ?? null,
                  },
                ])
              }
            >
              <Plus className="size-3.5" />
              {t('addTrigger')}
            </Button>
          </div>
          <div className="space-y-2">
            {triggers.map((trigger, index) => (
              <WorkflowTriggerEditor
                key={index}
                trigger={trigger}
                index={index}
                project={project}
                steps={steps}
                canRemove={triggers.length > 1}
                onChange={(next) =>
                  setTriggers((prev) => prev.map((item, i) => (i === index ? next : item)))
                }
                onRemove={() => setTriggers((prev) => prev.filter((_, i) => i !== index))}
              />
            ))}
          </div>
        </div>

        <Separator />

        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
              {t('stepsHeading')}
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 gap-1 text-xs"
              disabled={steps.length >= 20}
              onClick={() =>
                setSteps((prev) => [
                  ...prev,
                  {
                    stepKey: nextStepKey(prev),
                    name: '',
                    agentId: agents[0]?.id ?? 0,
                    prompt: '',
                    role: 'worker',
                    maxRounds: 1,
                    onMaxRounds: 'fail',
                    continueConversation: true,
                  },
                ])
              }
            >
              <Plus className="size-3.5" />
              {t('addStep')}
            </Button>
          </div>
          <div className="space-y-2">
            {steps.map((step, index) => (
              <WorkflowStepEditor
                key={step.stepKey}
                step={step}
                index={index}
                total={steps.length}
                earlierSteps={steps.slice(0, index)}
                agents={agents}
                onChange={(next) =>
                  setSteps((prev) => prev.map((item, i) => (i === index ? next : item)))
                }
                onMove={(delta) => moveStep(index, delta)}
                onRemove={() => removeStep(index)}
              />
            ))}
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="ghost" onClick={onClose} disabled={saving}>
            {tCommon('cancel')}
          </Button>
          <Button type="button" onClick={() => void handleSubmit()} disabled={!isValid || saving}>
            {saving ? tCommon('saving') : tCommon('save')}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
