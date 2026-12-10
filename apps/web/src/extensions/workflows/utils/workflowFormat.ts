import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import type {
  WorkflowRunDetail,
  WorkflowStep,
  WorkflowStepRunStatus,
  WorkflowTrigger,
} from '../workflows.api';

export function formatTokens(input: number | null, output: number | null): string {
  const total = (input ?? 0) + (output ?? 0);
  if (total <= 0) return '—';
  if (total >= 1_000_000) return `${(total / 1_000_000).toFixed(1)}M`;
  if (total >= 1_000) return `${(total / 1_000).toFixed(1)}k`;
  return String(total);
}

export function formatDuration(startedAt: string, finishedAt: string | null): string {
  const start = new Date(startedAt).getTime();
  const end = finishedAt ? new Date(finishedAt).getTime() : Date.now();
  const sec = Math.max(0, Math.round((end - start) / 1000));
  if (sec < 60) return `${sec}s`;
  const min = Math.floor(sec / 60);
  const rem = sec % 60;
  return rem > 0 ? `${min}m ${rem}s` : `${min}m`;
}

export function describeTriggerDetail(
  trigger: WorkflowTrigger,
  project: ProjectDetail,
): { subtitle: string; color: string | null } {
  if (trigger.type === 'status_entered') {
    const col = project.columns.find((c) => c.id === trigger.columnId);
    return { subtitle: col?.name ?? '—', color: col?.color ?? null };
  }
  if (trigger.type === 'label_added') {
    const lbl = project.labels.find((l) => l.id === trigger.labelId);
    return { subtitle: lbl?.name ?? '—', color: lbl?.color ?? null };
  }
  if (trigger.type === 'issue_created') {
    const parts: string[] = [];
    const col = project.columns.find((c) => c.id === trigger.columnId);
    const lbl = project.labels.find((l) => l.id === trigger.labelId);
    const typ = project.issueTypes.find((t) => t.id === trigger.issueTypeId);
    if (col) parts.push(col.name);
    if (typ) parts.push(typ.name);
    if (lbl) parts.push(lbl.name);
    return { subtitle: parts.join(' · '), color: col?.color ?? lbl?.color ?? null };
  }
  if (trigger.type === 'cron') {
    return { subtitle: trigger.cron ?? 'UTC', color: null };
  }
  return { subtitle: '', color: null };
}

export function latestStepStateMap(
  run: WorkflowRunDetail | null,
): Map<string, { status: WorkflowStepRunStatus; round: number }> {
  const map = new Map<string, { status: WorkflowStepRunStatus; round: number }>();
  if (!run) return map;
  for (const sr of run.steps) {
    map.set(sr.stepKey, { status: sr.status, round: sr.round });
  }
  return map;
}

export function resolveSendBackKey(steps: WorkflowStep[], reviewer: WorkflowStep): string | null {
  if (reviewer.role !== 'reviewer') return null;
  const idx = steps.findIndex((s) => s.stepKey === reviewer.stepKey);
  if (idx <= 0) return null;
  if (reviewer.sendBackToStepKey) {
    const targetIdx = steps.findIndex((s) => s.stepKey === reviewer.sendBackToStepKey);
    if (targetIdx >= 0 && targetIdx < idx) return reviewer.sendBackToStepKey;
  }
  return steps[idx - 1]?.stepKey ?? null;
}
