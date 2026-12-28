'use client';

import { useShell } from '@/context/shellContext';
import { useSettingsSectionText } from '@/hooks/useSectionLabels';
import SectionPageView from '@/components/common/page/SectionPageView';
import SlackChannelSettings from './components/SlackChannelSettings';

export default function SlackChannelPage() {
  const sectionText = useSettingsSectionText()('slack-channel');
  const { project } = useShell();
  if (!project) return null;
  return (
    <SectionPageView title={sectionText.label} description={sectionText.description}>
      <SlackChannelSettings project={project} />
    </SectionPageView>
  );
}
