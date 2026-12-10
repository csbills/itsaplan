import type { Locale } from '@/i18n/locales';
import type { MessageTree } from '@/i18n/messages';
import { workflowMessagesEn } from './messages.en';
import { workflowMessagesPtBr } from './messages.pt-BR';

export const cloudMessages = workflowMessagesEn;

export async function loadCloudMessages(locale: Locale): Promise<MessageTree> {
  if (locale === 'pt-BR') return workflowMessagesPtBr;
  return {};
}
