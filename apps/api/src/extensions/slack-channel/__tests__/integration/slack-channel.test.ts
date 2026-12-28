import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { db, issueDevelopmentLink, slackChannelNotice, userSlackAccount } from '@repo/db';
import { authedApi, createProject, type Api } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { exampleDrift } from '#tests/helpers/webhooks';
import { registerExtensions } from '../../../index';
import { SLACK_NOTICE_EVENT, sendDueSlackNotices } from '../../notices';

const CHANNEL = 'C0123ABCD';
const realFetch = globalThis.fetch;
let unregister: () => void;
let posts: Record<string, unknown>[];
let answers: (() => Response)[];

beforeEach(async () => {
  await resetDb();
  unregister = registerExtensions();
  posts = [];
  answers = [];
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    if (url === 'https://slack.com/api/auth.test') {
      return Response.json({ ok: true, bot_id: 'B1', team_id: 'T1', team: 'Acme' });
    }
    if (url !== 'https://slack.com/api/chat.postMessage') return realFetch(input, init);
    posts.push(JSON.parse(String(init?.body)));
    return answers.shift()?.() ?? Response.json({ ok: true, ts: `${posts.length}.1` });
  }) as typeof fetch;
});

afterEach(() => {
  globalThis.fetch = realFetch;
  unregister();
});

async function setup({ slack = true } = {}) {
  const owner = await signUpTestUser();
  const api = authedApi(owner.cookie);
  const project = (await createProject(api, { key: 'WEB', name: 'Web' })).data!;
  const { columns } = (await api.projects({ projectKey: project.ref }).get()).data!;
  if (slack) {
    await api.god['slack-settings'].put({
      enabled: true,
      botToken: 'xoxb-1',
      clientId: '1.2',
      clientSecret: 'secret',
    });
  }
  const [todo, review] = columns;
  return { api, owner, ref: project.ref, todo: todo!.id, review: review!.id };
}

const channel = (api: Api, ref: string) => api.projects({ projectKey: ref })['slack-channel'];

async function setupReview(options?: { slack?: boolean }) {
  const base = await setup(options);
  const { api, ref, review, todo } = base;
  await channel(api, ref).put({ channel: CHANNEL, columnIds: [review] });
  const hook = await api
    .projects({ projectKey: ref })
    .webhooks.post({ url: 'https://example.com/hook', events: ['issue.slack_notice'] });
  const issue = (
    await api.projects({ projectKey: ref }).issues.post({ title: 'Checkout fails', columnId: todo })
  ).data!;
  const move = (columnId: number) => api.issues({ issueId: issue.id }).patch({ columnId });
  const events = async () =>
    (
      await api.webhooks({ webhookId: hook.data!.id }).deliveries.get({ query: {} })
    ).data!.items.map((one) => (one.payload as { data: Record<string, unknown> }).data);
  return { ...base, issue, move, events };
}

describe('slack channel', () => {
  it('stores the channel of a link and its states, and turns off on an empty channel', async () => {
    const { api, ref, review } = await setup();
    const saved = await channel(api, ref).put({
      channel: `https://acme.slack.com/archives/${CHANNEL}`,
      columnIds: [review],
    });
    expect(saved.status).toBe(200);
    const on = { channelId: CHANNEL, columnIds: [review], connected: true, lastError: null };
    expect((await channel(api, ref).get()).data).toEqual(on);

    await channel(api, ref).put({ channel: '', columnIds: [] });
    expect((await channel(api, ref).get()).data).toMatchObject({ channelId: null, columnIds: [] });
  });

  it('refuses a channel name, a state of another project and someone outside the project', async () => {
    const { api, ref, review } = await setup();
    const named = await channel(api, ref).put({ channel: '#reviews', columnIds: [review] });
    expect(named.status).toBe(400);

    const other = (await createProject(api, { key: 'OPS', name: 'Ops' })).data!;
    const foreign = (await api.projects({ projectKey: other.ref }).get()).data!.columns[0]!.id;
    const wrong = await channel(api, ref).put({ channel: CHANNEL, columnIds: [foreign] });
    expect(wrong.status).toBe(400);

    const stranger = authedApi((await signUpTestUser()).cookie);
    expect((await channel(stranger, ref).get()).status).toBe(403);
    const write = await channel(stranger, ref).put({ channel: CHANNEL, columnIds: [review] });
    expect(write.status).toBe(403);
  });

  it('posts the issue with its open pull request and sends the message in the event', async () => {
    const { owner, issue, move, review, events } = await setupReview();
    await db.insert(userSlackAccount).values({
      userId: owner.userId,
      slackTeamId: 'T1',
      slackUserId: 'U1',
    });
    const pull = {
      issueId: issue.id,
      provider: 'github',
      repository: 'acme/web',
      title: 'Fix',
      targetBranch: 'main',
    };
    await db.insert(issueDevelopmentLink).values([
      {
        ...pull,
        externalKey: '7',
        number: 7,
        url: 'https://github.com/acme/web/pull/7',
        state: 'open',
      },
      {
        ...pull,
        externalKey: '6',
        number: 6,
        url: 'https://github.com/acme/web/pull/6',
        state: 'merged',
      },
    ]);

    await move(review);
    await sendDueSlackNotices();

    expect(posts).toHaveLength(1);
    expect(posts[0]).toMatchObject({ channel: CHANNEL, unfurl_links: false });
    expect(posts[0]).not.toHaveProperty('thread_ts');
    expect(posts[0]!.text).toContain(`${issue.identifier} · Checkout fails`);
    expect(posts[0]!.text).toContain('<https://github.com/acme/web/pull/7|web #7>');
    expect(posts[0]!.text).not.toContain('#6');
    expect(posts[0]!.text).toContain('<@U1>');

    const [data] = await events();
    expect(data).toMatchObject({
      identifier: issue.identifier,
      columnId: review,
      pullRequests: [{ repository: 'acme/web', number: 7 }],
      slackMessage: { channelId: CHANNEL, ts: '1.1', threadTs: '1.1' },
    });
    expect(exampleDrift(SLACK_NOTICE_EVENT.example, data)).toEqual([]);
  });

  it('answers the first message when the issue enters the state again', async () => {
    const { move, todo, review, events } = await setupReview();
    await move(review);
    await sendDueSlackNotices();
    await move(todo);
    await move(review);
    await sendDueSlackNotices();

    expect(posts).toHaveLength(2);
    expect(posts[1]).toMatchObject({ thread_ts: '1.1' });
    expect((await events())[0]).toMatchObject({ slackMessage: { ts: '2.1', threadTs: '1.1' } });
  });

  it('posts nothing for another state or for an issue that has left the state', async () => {
    const { move, todo, review, events } = await setupReview();
    await move(review);
    await move(todo);
    await sendDueSlackNotices();
    expect(posts).toEqual([]);
    expect(await events()).toEqual([]);
  });

  it('sends the event with no message when Slack refuses, and shows why', async () => {
    const { api, ref, move, review, events } = await setupReview();
    answers = [() => Response.json({ ok: false, error: 'not_in_channel' })];
    await move(review);
    await sendDueSlackNotices();

    expect(await events()).toMatchObject([{ slackMessage: null }]);
    expect((await channel(api, ref).get()).data!.lastError).toBe('not_in_channel');
  });

  it('sends the event with no message while no Slack app serves the project', async () => {
    const { move, review, events } = await setupReview({ slack: false });
    await move(review);
    await sendDueSlackNotices();
    expect(posts).toEqual([]);
    expect(await events()).toMatchObject([{ slackMessage: null }]);
  });

  it('tries again after an outage and sends one event', async () => {
    const { api, ref, move, review, events } = await setupReview();
    answers = [() => new Response('', { status: 503 })];
    await move(review);
    await sendDueSlackNotices();
    expect(await events()).toEqual([]);

    await db.update(slackChannelNotice).set({ nextAttemptAt: new Date(0) });
    await sendDueSlackNotices();
    expect(posts).toHaveLength(2);
    expect(await events()).toMatchObject([{ slackMessage: { ts: '2.1' } }]);
    expect((await channel(api, ref).get()).data!.lastError).toBeNull();
  });

  it('does not post again when only the event was left to send', async () => {
    const { move, review, events } = await setupReview();
    await move(review);
    await db.update(slackChannelNotice).set({ ts: '9.1', threadTs: '9.1' });
    await sendDueSlackNotices();
    expect(posts).toEqual([]);
    expect(await events()).toMatchObject([{ slackMessage: { ts: '9.1' } }]);
  });
});
