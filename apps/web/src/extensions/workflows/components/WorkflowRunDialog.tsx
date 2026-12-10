'use client';

import { useState } from 'react';
import { Hash, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { IssueSearchHit } from '@/lib/api/endpoints/issues';
import IssuePickerDialog from '@/components/common/overlay/IssuePickerDialog';
import Modal from '@/components/common/overlay/Modal';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import type { AgentWorkflow, RunWorkflowInput } from '../workflows.api';

export default function WorkflowRunDialog({
  projectKey,
  workflow,
  running,
  onRun,
  onClose,
}: {
  projectKey: string;
  workflow: AgentWorkflow;
  running: boolean;
  onRun: (input: RunWorkflowInput) => Promise<void>;
  onClose: () => void;
}) {
  const t = useTranslations('workflows');
  const tCommon = useTranslations('common');
  const [issue, setIssue] = useState<IssueSearchHit | null>(null);
  const [pickingIssue, setPickingIssue] = useState(false);
  const [prompt, setPrompt] = useState('');

  async function submit() {
    await onRun({
      issueId: issue?.id ?? null,
      prompt: prompt.trim(),
    });
  }

  return (
    <>
      <Modal
        title={t('runDialogTitle', { name: workflow.name })}
        description={t('runDialogDescription')}
        onClose={onClose}
      >
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label>{t('optionalIssue')}</Label>
            {issue ? (
              <div className="flex items-center gap-2 rounded-md border bg-muted/40 px-2.5 py-1.5 text-xs">
                <Hash className="size-3.5 shrink-0 text-muted-foreground" />
                <span className="font-mono text-muted-foreground">{issue.identifier}</span>
                <span className="min-w-0 flex-1 truncate" dir="auto">
                  {issue.title}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  onClick={() => setIssue(null)}
                  aria-label={t('clearIssue')}
                >
                  <X className="size-3.5" />
                </Button>
              </div>
            ) : (
              <div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setPickingIssue(true)}
                >
                  {t('pickIssue')}
                </Button>
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="wf-run-prompt">{t('extraInputLabel')}</Label>
            <Textarea
              id="wf-run-prompt"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder={t('extraInputPlaceholder')}
              rows={3}
              maxLength={20_000}
            />
          </div>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={onClose} disabled={running}>
              {tCommon('cancel')}
            </Button>
            <Button type="button" onClick={() => void submit()} disabled={running}>
              {running ? t('starting') : t('startRun')}
            </Button>
          </div>
        </div>
      </Modal>

      {pickingIssue && (
        <IssuePickerDialog
          projectKey={projectKey}
          title={t('pickIssue')}
          prompt={t('pickIssue')}
          onPick={(hit) => {
            setIssue(hit);
            setPickingIssue(false);
          }}
          onClose={() => setPickingIssue(false)}
        />
      )}
    </>
  );
}
