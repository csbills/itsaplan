'use client';

import { ArrowDown, ArrowUp, ShieldCheck, Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ProjectAgent } from '@/lib/api/endpoints/agents';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import type {
  WorkflowMaxRoundsBehavior,
  WorkflowStepInput,
  WorkflowStepRole,
} from '../workflows.api';

const PREV_STEP_VALUE = '__previous__';

export default function WorkflowStepEditor({
  step,
  index,
  total,
  earlierSteps,
  agents,
  onChange,
  onMove,
  onRemove,
}: {
  step: WorkflowStepInput;
  index: number;
  total: number;
  earlierSteps: WorkflowStepInput[];
  agents: ProjectAgent[];
  onChange: (next: WorkflowStepInput) => void;
  onMove: (delta: -1 | 1) => void;
  onRemove: () => void;
}) {
  const t = useTranslations('workflows');
  const isReviewer = (step.role ?? 'worker') === 'reviewer';

  return (
    <div className="space-y-3 rounded-lg border bg-card p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="grid size-6 shrink-0 place-items-center rounded-md bg-muted text-xs font-medium tabular-nums">
          {index + 1}
        </span>
        <Input
          value={step.name}
          onChange={(e) => onChange({ ...step, name: e.target.value })}
          placeholder={t('stepNamePlaceholder')}
          className="h-8 min-w-[160px] flex-1 text-xs"
          maxLength={120}
        />
        <div className="w-[180px]">
          <Select
            value={String(step.agentId)}
            onValueChange={(v) => onChange({ ...step, agentId: Number(v) })}
          >
            <SelectTrigger className="h-8 text-xs">
              <SelectValue placeholder={t('stepAgent')} />
            </SelectTrigger>
            <SelectContent>
              {agents.map((agent) => (
                <SelectItem key={agent.id} value={String(agent.id)}>
                  {agent.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="w-[130px]">
          <Select
            value={step.role ?? 'worker'}
            onValueChange={(v) => {
              const role = v as WorkflowStepRole;
              onChange({
                ...step,
                role,
                maxRounds: role === 'reviewer' ? (step.maxRounds ?? 3) : 1,
                sendBackToStepKey: role === 'reviewer' ? (step.sendBackToStepKey ?? null) : null,
              });
            }}
          >
            <SelectTrigger className="h-8 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="worker">{t('roles.worker')}</SelectItem>
              {index > 0 && <SelectItem value="reviewer">{t('roles.reviewer')}</SelectItem>}
            </SelectContent>
          </Select>
        </div>

        <div className="flex items-center gap-0.5">
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            disabled={index === 0}
            onClick={() => onMove(-1)}
            aria-label={t('moveUp')}
          >
            <ArrowUp className="size-3.5" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            disabled={index === total - 1}
            onClick={() => onMove(1)}
            aria-label={t('moveDown')}
          >
            <ArrowDown className="size-3.5" />
          </Button>
          {total > 1 && (
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              onClick={onRemove}
              aria-label={t('remove')}
            >
              <Trash2 className="size-3.5 text-muted-foreground" />
            </Button>
          )}
        </div>
      </div>

      <div className="space-y-1">
        <Label className="text-[11px] text-muted-foreground">{t('stepPrompt')}</Label>
        <Textarea
          value={step.prompt ?? ''}
          onChange={(e) => onChange({ ...step, prompt: e.target.value })}
          placeholder={t('stepPromptPlaceholder')}
          rows={2}
          className="min-h-[60px] text-xs"
          maxLength={20_000}
        />
      </div>

      {isReviewer && (
        <div className="grid grid-cols-1 gap-2.5 rounded-md bg-muted/40 p-2.5 sm:grid-cols-3">
          <div className="space-y-1">
            <Label className="flex items-center gap-1 text-[11px] text-muted-foreground">
              <ShieldCheck className="size-3 text-amber-500" />
              {t('sendBackTo')}
            </Label>
            <Select
              value={step.sendBackToStepKey ?? PREV_STEP_VALUE}
              onValueChange={(v) =>
                onChange({ ...step, sendBackToStepKey: v === PREV_STEP_VALUE ? null : v })
              }
            >
              <SelectTrigger className="h-8 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={PREV_STEP_VALUE}>{t('previousStep')}</SelectItem>
                {earlierSteps.map((s, idx) => (
                  <SelectItem key={s.stepKey} value={s.stepKey}>
                    {idx + 1}. {s.name || s.stepKey}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <Label className="text-[11px] text-muted-foreground">{t('maxRounds')}</Label>
            <Input
              type="number"
              min={1}
              max={10}
              value={step.maxRounds ?? 3}
              onChange={(e) =>
                onChange({
                  ...step,
                  maxRounds: Math.min(10, Math.max(1, Number(e.target.value) || 1)),
                })
              }
              className="h-8 text-xs"
            />
          </div>

          <div className="space-y-1">
            <Label className="text-[11px] text-muted-foreground">{t('onMaxRounds')}</Label>
            <Select
              value={step.onMaxRounds ?? 'fail'}
              onValueChange={(v) =>
                onChange({ ...step, onMaxRounds: v as WorkflowMaxRoundsBehavior })
              }
            >
              <SelectTrigger className="h-8 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="fail">{t('maxRoundsBehaviors.fail')}</SelectItem>
                <SelectItem value="continue">{t('maxRoundsBehaviors.continue')}</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      )}

      <label className="flex items-center gap-2 text-xs text-muted-foreground">
        <Checkbox
          checked={step.continueConversation !== false}
          onCheckedChange={(checked) =>
            onChange({ ...step, continueConversation: checked === true })
          }
        />
        <span>{t('continueConversation')}</span>
      </label>
    </div>
  );
}
