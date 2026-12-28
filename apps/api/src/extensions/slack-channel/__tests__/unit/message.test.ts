import { describe, expect, it } from 'bun:test';
import { noticeText } from '../../message';
import { parseChannelId } from '../../service';

const notice = {
  identifier: 'WEB-142',
  title: 'Checkout fails',
  url: 'https://plan.example.com/acme/web/issue/WEB-142',
  state: 'In review',
  labels: ['frontend', 'bug'],
  pullRequests: [
    { repository: 'acme/web', number: 318, url: 'https://github.com/acme/web/pull/318' },
  ],
  person: { name: 'Maya Chen', slackUserId: 'U1' },
};

describe('noticeText', () => {
  it('links the issue and its pull request and mentions the person', () => {
    expect(noticeText(notice)).toBe(
      '👀 *<https://plan.example.com/acme/web/issue/WEB-142|WEB-142 · Checkout fails>*\n' +
        '*In review* · PR: <https://github.com/acme/web/pull/318|web #318> · frontend, bug · <@U1>',
    );
  });

  it('leaves out what the issue does not have', () => {
    expect(noticeText({ ...notice, labels: [], pullRequests: [], person: null })).toEndWith(
      '\n*In review*',
    );
  });

  it('writes the name of someone with no Slack account, and lets no text mention anyone', () => {
    const text = noticeText({
      ...notice,
      title: '<!channel> & <@U9>',
      labels: ['<!here>'],
      person: { name: '<@U8>', slackUserId: null },
    });
    expect(text).toContain('&lt;!channel&gt; &amp; &lt;@U9&gt;');
    expect(text).not.toMatch(/<[!@]/);
  });
});

describe('parseChannelId', () => {
  it('takes an id or a link to the channel', () => {
    expect(parseChannelId(' C0123ABCD ')).toBe('C0123ABCD');
    expect(parseChannelId('https://acme.slack.com/archives/C0123ABCD/p1768472647512000')).toBe(
      'C0123ABCD',
    );
  });

  it('refuses a name, a person and another site', () => {
    for (const value of ['#reviews', 'U0123ABCD', 'https://example.com/archives/C0123ABCD']) {
      expect(parseChannelId(value)).toBeNull();
    }
  });
});
