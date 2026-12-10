'use client';

import { History, Pencil, Play, Plus, Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import OnOffStatus from '@/components/common/fields/OnOffStatus';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import type { AgentWorkflow } from '../workflows.api';

export default function WorkflowToolbar({
  workflows,
  selected,
  canCreate,
  canEdit,
  canDelete,
  hasAgents,
  dockOpen,
  toggling,
  onSelect,
  onToggleStatus,
  onRun,
  onEdit,
  onDelete,
  onNew,
  onToggleDock,
}: {
  workflows: AgentWorkflow[];
  selected: AgentWorkflow | null;
  canCreate: boolean;
  canEdit: boolean;
  canDelete: boolean;
  hasAgents: boolean;
  dockOpen: boolean;
  toggling: boolean;
  onSelect: (workflowId: number) => void;
  onToggleStatus: (active: boolean) => void;
  onRun: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onNew: () => void;
  onToggleDock: () => void;
}) {
  const t = useTranslations('workflows');

  return (
    <div className="flex flex-wrap items-center gap-2">
      {workflows.length > 0 && selected && (
        <>
          <Select value={String(selected.id)} onValueChange={(v) => onSelect(Number(v))}>
            <SelectTrigger className="h-8 w-[220px] text-xs">
              <SelectValue placeholder={t('workflowSelector')} />
            </SelectTrigger>
            <SelectContent>
              {workflows.map((wf) => (
                <SelectItem key={wf.id} value={String(wf.id)}>
                  {wf.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {canEdit ? (
            <label className="flex items-center gap-2 rounded-md border px-2.5 py-1 text-xs">
              <Switch
                size="sm"
                checked={selected.status === 'active'}
                disabled={toggling}
                onCheckedChange={onToggleStatus}
              />
              <span>{selected.status === 'active' ? t('active') : t('paused')}</span>
            </label>
          ) : (
            <OnOffStatus on={selected.status === 'active'} className="px-2 text-xs">
              {selected.status === 'active' ? t('active') : t('paused')}
            </OnOffStatus>
          )}

          {canEdit && (
            <Button size="sm" variant="outline" onClick={onRun} className="h-8 gap-1.5 text-xs">
              <Play className="size-3.5" />
              {t('runNow')}
            </Button>
          )}

          {canEdit && (
            <Button size="sm" variant="outline" onClick={onEdit} className="h-8 gap-1.5 text-xs">
              <Pencil className="size-3.5" />
              {t('editWorkflow')}
            </Button>
          )}

          {canDelete && (
            <Button
              size="icon-sm"
              variant="ghost"
              onClick={onDelete}
              title={t('deleteWorkflow')}
              aria-label={t('deleteWorkflow')}
            >
              <Trash2 className="size-3.5 text-muted-foreground" />
            </Button>
          )}

          {!dockOpen && (
            <Button
              size="sm"
              variant="ghost"
              onClick={onToggleDock}
              className="h-8 gap-1.5 text-xs"
            >
              <History className="size-3.5" />
              {t('showRuns')}
            </Button>
          )}
        </>
      )}

      {canCreate && hasAgents && (
        <Button size="sm" onClick={onNew} className="h-8 gap-1.5 text-xs">
          <Plus className="size-3.5" />
          {t('newWorkflow')}
        </Button>
      )}
    </div>
  );
}
