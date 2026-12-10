'use client';

import { FolderKanban } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { Project } from '@/lib/api/endpoints/projects';
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import { useProjectsQuery } from '@/services/projects.service';

// The projects a page can move to: every other active project with Docs turned on,
// grouped by team. The API still checks that the caller may create pages there.
export default function DocumentProjectMoveDialog({
  projectKey,
  onPick,
  onClose,
}: {
  projectKey: string;
  onPick: (project: Project) => void;
  onClose: () => void;
}) {
  const t = useTranslations('documents');
  const projects = useProjectsQuery();
  const targets = (projects.data ?? []).filter(
    (project) => project.ref !== projectKey && project.documentsEnabled && !project.archivedAt,
  );
  const teams = [...new Set(targets.map((project) => project.teamName))];

  return (
    <CommandDialog
      open
      onOpenChange={onClose}
      title={t('moveToProject')}
      description={t('moveToProjectDescription')}
    >
      <CommandInput placeholder={t('search')} />
      <CommandList>
        <CommandEmpty>
          {projects.isLoading ? t('linkWorkItem.loading') : t('noResults')}
        </CommandEmpty>
        {teams.map((teamName) => (
          <CommandGroup key={teamName} heading={teamName}>
            {targets
              .filter((project) => project.teamName === teamName)
              .map((project) => (
                <CommandItem
                  key={project.id}
                  value={project.ref}
                  keywords={[project.name, project.key, teamName]}
                  onSelect={() => onPick(project)}
                >
                  <FolderKanban className="size-4" />
                  <span className="min-w-0 flex-1 truncate" dir="auto">
                    {project.name}
                  </span>
                  <span className="text-xs text-muted-foreground" dir="ltr">
                    {project.key}
                  </span>
                </CommandItem>
              ))}
          </CommandGroup>
        ))}
      </CommandList>
    </CommandDialog>
  );
}
