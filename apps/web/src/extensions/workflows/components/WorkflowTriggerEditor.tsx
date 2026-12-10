'use client';

import { Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import type {
  WorkflowStepInput,
  WorkflowTriggerInput,
  WorkflowTriggerType,
} from '../workflows.api';

const ANY_VALUE = '__any__';
const FIRST_STEP_VALUE = '__first__';
const TRIGGER_TYPES: WorkflowTriggerType[] = [
  'manual',
  'status_entered',
  'issue_created',
  'label_added',
  'cron',
];

export default function WorkflowTriggerEditor({
  trigger,
  index,
  project,
  steps,
  canRemove,
  onChange,
  onRemove,
}: {
  trigger: WorkflowTriggerInput;
  index: number;
  project: ProjectDetail;
  steps: WorkflowStepInput[];
  canRemove: boolean;
  onChange: (next: WorkflowTriggerInput) => void;
  onRemove: () => void;
}) {
  const t = useTranslations('workflows');
  const showColumn = trigger.type === 'status_entered' || trigger.type === 'issue_created';
  const showLabel =
    trigger.type === 'label_added' ||
    trigger.type === 'status_entered' ||
    trigger.type === 'issue_created';
  const showType = showLabel;

  return (
    <div className="space-y-3 rounded-lg border bg-card p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-medium text-muted-foreground">#{index + 1}</span>
        <div className="w-[190px]">
          <Select
            value={trigger.type}
            onValueChange={(value) => {
              const type = value as WorkflowTriggerType;
              let columnId: number | null = null;
              if (type === 'status_entered') {
                columnId = trigger.columnId ?? project.columns[0]?.id ?? null;
              } else if (type === 'issue_created') {
                columnId = trigger.columnId ?? null;
              }
              const labelId =
                type === 'label_added' ? (trigger.labelId ?? project.labels[0]?.id ?? null) : null;
              onChange({
                ...trigger,
                type,
                columnId,
                labelId,
                cron: type === 'cron' ? (trigger.cron ?? '0 9 * * 1-5') : null,
              });
            }}
          >
            <SelectTrigger className="h-8 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {TRIGGER_TYPES.map((type) => (
                <SelectItem key={type} value={type}>
                  {t(`triggerTypes.${type}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <Input
          value={trigger.name ?? ''}
          onChange={(e) => onChange({ ...trigger, name: e.target.value })}
          placeholder={t('triggerNamePlaceholder')}
          className="h-8 min-w-[140px] flex-1 text-xs"
          maxLength={120}
        />

        <div className="flex items-center gap-1.5">
          <Switch
            size="sm"
            checked={trigger.enabled !== false}
            onCheckedChange={(checked) => onChange({ ...trigger, enabled: checked })}
          />
          {canRemove && (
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

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
        {showColumn && (
          <div className="space-y-1">
            <Label className="text-[11px] text-muted-foreground">{t('columnLabel')}</Label>
            <Select
              value={trigger.columnId != null ? String(trigger.columnId) : ANY_VALUE}
              onValueChange={(v) =>
                onChange({ ...trigger, columnId: v === ANY_VALUE ? null : Number(v) })
              }
            >
              <SelectTrigger className="h-8 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {trigger.type !== 'status_entered' && (
                  <SelectItem value={ANY_VALUE}>{t('anyColumn')}</SelectItem>
                )}
                {project.columns.map((col) => (
                  <SelectItem key={col.id} value={String(col.id)}>
                    {col.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}

        {showLabel && (
          <div className="space-y-1">
            <Label className="text-[11px] text-muted-foreground">{t('labelFilter')}</Label>
            <Select
              value={trigger.labelId != null ? String(trigger.labelId) : ANY_VALUE}
              onValueChange={(v) =>
                onChange({ ...trigger, labelId: v === ANY_VALUE ? null : Number(v) })
              }
            >
              <SelectTrigger className="h-8 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {trigger.type !== 'label_added' && (
                  <SelectItem value={ANY_VALUE}>{t('anyLabel')}</SelectItem>
                )}
                {project.labels.map((lbl) => (
                  <SelectItem key={lbl.id} value={String(lbl.id)}>
                    {lbl.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}

        {showType && project.issueTypes.length > 0 && (
          <div className="space-y-1">
            <Label className="text-[11px] text-muted-foreground">{t('issueTypeFilter')}</Label>
            <Select
              value={trigger.issueTypeId != null ? String(trigger.issueTypeId) : ANY_VALUE}
              onValueChange={(v) =>
                onChange({ ...trigger, issueTypeId: v === ANY_VALUE ? null : Number(v) })
              }
            >
              <SelectTrigger className="h-8 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ANY_VALUE}>{t('anyIssueType')}</SelectItem>
                {project.issueTypes.map((typ) => (
                  <SelectItem key={typ.id} value={String(typ.id)}>
                    {typ.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}

        {trigger.type === 'cron' && (
          <div className="space-y-1 sm:col-span-2">
            <Label className="text-[11px] text-muted-foreground">{t('cronLabel')}</Label>
            <Input
              dir="ltr"
              value={trigger.cron ?? ''}
              onChange={(e) => onChange({ ...trigger, cron: e.target.value })}
              placeholder={t('cronPlaceholder')}
              className="h-8 font-mono text-xs"
              maxLength={120}
            />
          </div>
        )}

        {steps.length > 1 && (
          <div className="space-y-1">
            <Label className="text-[11px] text-muted-foreground">{t('entryStepLabel')}</Label>
            <Select
              value={trigger.entryStepKey ?? FIRST_STEP_VALUE}
              onValueChange={(v) =>
                onChange({ ...trigger, entryStepKey: v === FIRST_STEP_VALUE ? null : v })
              }
            >
              <SelectTrigger className="h-8 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={FIRST_STEP_VALUE}>{t('firstStep')}</SelectItem>
                {steps.map((s, idx) => (
                  <SelectItem key={s.stepKey} value={s.stepKey}>
                    {idx + 1}. {s.name || s.stepKey}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
      </div>
    </div>
  );
}
