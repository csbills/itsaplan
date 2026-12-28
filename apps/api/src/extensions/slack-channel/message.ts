export interface NoticePullRequest {
  repository: string;
  number: number;
  url: string;
}

export interface NoticeMessage {
  identifier: string;
  title: string;
  url: string | null;
  state: string;
  labels: string[];
  pullRequests: NoticePullRequest[];
  // `slackUserId` is null for someone who has not connected a Slack account.
  person: { name: string; slackUserId: string | null } | null;
}

// Slack mrkdwn treats only these three as markup.
function escape(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function link(url: string | null, label: string): string {
  return url ? `<${url}|${escape(label)}>` : escape(label);
}

// The text has no words of its own, so it reads the same in every interface language.
export function noticeText(notice: NoticeMessage): string {
  const pulls = notice.pullRequests.map((pull) =>
    link(pull.url, `${pull.repository.split('/').pop()} #${pull.number}`),
  );
  const { person } = notice;
  const details = [
    `*${escape(notice.state)}*`,
    pulls.length > 0 ? `PR: ${pulls.join(', ')}` : '',
    notice.labels.map(escape).join(', '),
    person ? (person.slackUserId ? `<@${person.slackUserId}>` : escape(person.name)) : '',
  ];
  return [
    `👀 *${link(notice.url, `${notice.identifier} · ${notice.title}`)}*`,
    details.filter(Boolean).join(' · '),
  ].join('\n');
}
