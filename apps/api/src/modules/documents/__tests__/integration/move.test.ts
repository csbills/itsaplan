import { beforeEach, describe, expect, it } from 'bun:test';
import { authedApi, createProject } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';

type Client = ReturnType<typeof authedApi>;

const contentJson = {
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Hello world' }] }],
};

async function setup() {
  const owner = await signUpTestUser();
  const api = authedApi(owner.cookie);
  const source = (await createProject(api, { key: 'MKT', name: 'Marketing' })).data!;
  const target = (await createProject(api, { key: 'OPS', name: 'Operations' })).data!;
  return { api, email: owner.email, source, target };
}

// Signs up a user, invites them to the first project, and adds them to the others: the
// invite makes them a member of the team.
async function joinProjects(owner: Client, projectKeys: string[]): Promise<Client> {
  const user = await signUpTestUser();
  const api = authedApi(user.cookie);
  const [first, ...rest] = projectKeys;
  const invite = await owner
    .projects({ projectKey: first! })
    .invites.post({ email: user.email, role: 'member' });
  await api.invites({ token: invite.data!.token }).accept.post();
  for (const projectKey of rest) {
    await owner.projects({ projectKey }).members.post({ userId: user.userId, role: 'member' });
  }
  return api;
}

function documents(api: Client, projectKey = 'MKT') {
  return api.projects({ projectKey }).documents;
}

async function createPage(api: Client, body: Parameters<ReturnType<typeof documents>['post']>[0]) {
  return (await documents(api).post(body)).data!;
}

describe('moving a document to another project', () => {
  beforeEach(resetDb);

  it('moves a page with its subpages, history, comments, files and favorites', async () => {
    const { api, target } = await setup();
    const page = await createPage(api, { title: 'Runbook', content: 'Hello world', contentJson });
    const child = await createPage(api, { title: 'Step 1', parentId: page.id });
    const doc = documents(api)({ documentId: page.id });

    expect(
      (await doc.comments.post({ body: 'Check', quote: 'Hello', from: 1, to: 6, version: 1 }))
        .status,
    ).toBe(201);
    const asset = (
      await doc.assets.post({ file: new File(['bytes'], 'diagram.png', { type: 'image/png' }) })
    ).data!;
    const edited = await doc.patch({ version: 1, content: `Hello ![d](${asset.embedUrl})` });
    expect(edited.status).toBe(200);
    await doc.preferences.patch({ isFavorite: true });
    expect((await doc.pin.patch({ isPinned: true })).status).toBe(200);

    const board = await api.projects({ projectKey: 'MKT' }).get();
    const issue = (
      await api
        .projects({ projectKey: 'MKT' })
        .issues.post({ columnId: board.data!.columns[0]!.id, title: 'Ship' })
    ).data!;
    expect((await doc.issues.post({ issueId: issue.id })).status).toBe(201);

    const moved = await doc.move.post({ version: edited.data!.version, projectId: target.id });
    expect(moved.status).toBe(200);
    const targetRef = encodeURIComponent(`${target.teamId}.OPS`);
    expect(moved.data).toMatchObject({
      id: page.id,
      projectId: target.id,
      parentId: null,
      isPinned: false,
      isFavorite: true,
      content: `Hello ![d](/protected-media/projects/${targetRef}/documents/${page.id}/assets/${asset.id}/raw)`,
    });

    expect((await doc.get()).status).toBe(404);
    const there = documents(api, 'OPS')({ documentId: page.id });
    const tree = (await documents(api, 'OPS').get({ query: {} })).data!;
    expect(tree.map((row) => [row.id, row.parentId])).toEqual(
      expect.arrayContaining([
        [page.id, null],
        [child.id, page.id],
      ]),
    );
    expect((await documents(api).get({ query: {} })).data).toEqual([]);
    expect((await there.assets({ publicId: asset.id }).raw.get()).status).toBe(200);
    expect((await there.comments.get()).data).toHaveLength(1);
    expect((await there.revisions.get()).data!.length).toBeGreaterThanOrEqual(3);
    expect((await there.issues.get()).data).toEqual([]);
  });

  it('points a page at the moved file of its subpage', async () => {
    const { api, target } = await setup();
    const page = await createPage(api, { title: 'Runbook' });
    const child = await createPage(api, { title: 'Step 1', parentId: page.id });
    const asset = (
      await documents(api)({ documentId: child.id }).assets.post({
        file: new File(['bytes'], 'diagram.png', { type: 'image/png' }),
      })
    ).data!;
    await documents(api)({ documentId: page.id }).patch({
      version: 1,
      content: `![d](${asset.embedUrl})`,
    });

    const moved = await documents(api)({ documentId: page.id }).move.post({
      version: 2,
      projectId: target.id,
    });
    const targetRef = encodeURIComponent(`${target.teamId}.OPS`);
    expect(moved.data?.content).toBe(
      `![d](/protected-media/projects/${targetRef}/documents/${child.id}/assets/${asset.id}/raw)`,
    );
  });

  it('places the page under a parent in the target project', async () => {
    const { api, target } = await setup();
    const page = await createPage(api, { title: 'Runbook' });
    const parent = (await documents(api, 'OPS').post({ title: 'Guides' })).data!;

    const moved = await documents(api)({ documentId: page.id }).move.post({
      version: 1,
      projectId: target.id,
      parentId: parent.id,
    });
    expect(moved.status).toBe(200);
    expect(moved.data).toMatchObject({ projectId: target.id, parentId: parent.id });
  });

  it('leaves a subpage private to someone else in the source project, at its root', async () => {
    const { api, target } = await setup();
    const member = await joinProjects(api, ['MKT']);
    const page = await createPage(api, { title: 'Runbook' });
    const secret = (
      await documents(member).post({ title: 'Notes', parentId: page.id, isPrivate: true })
    ).data!;

    const moved = await documents(api)({ documentId: page.id }).move.post({
      version: 1,
      projectId: target.id,
    });
    expect(moved.status).toBe(200);

    const left = await documents(member)({ documentId: secret.id }).get();
    expect(left.status).toBe(200);
    expect(left.data).toMatchObject({ projectId: secret.projectId, parentId: null });
  });

  it('refuses a stale version, the same project and a parent outside the target', async () => {
    const { api, source, target } = await setup();
    const page = await createPage(api, { title: 'Runbook' });
    const other = await createPage(api, { title: 'Other' });
    const move = documents(api)({ documentId: page.id }).move;

    expect((await move.post({ version: 2, projectId: target.id })).status).toBe(409);
    expect((await move.post({ version: 1, projectId: source.id })).status).toBe(400);
    expect((await move.post({ version: 1, projectId: target.id, parentId: other.id })).status).toBe(
      400,
    );
    expect((await move.post({ version: 1, projectId: 2_000_000_000 })).status).toBe(404);
    expect((await documents(api)({ documentId: page.id }).get()).data?.projectId).toBe(source.id);
  });

  it('refuses a project of another workspace', async () => {
    const { api, email } = await setup();
    const outsider = await signUpTestUser();
    const outsiderApi = authedApi(outsider.cookie);
    const foreign = (await createProject(outsiderApi, { key: 'EXT', name: 'External' })).data!;
    const invite = await outsiderApi
      .projects({ projectKey: 'EXT' })
      .invites.post({ email, role: 'member' });
    await api.invites({ token: invite.data!.token }).accept.post();
    const page = await createPage(api, { title: 'Runbook' });

    const moved = await documents(api)({ documentId: page.id }).move.post({
      version: 1,
      projectId: foreign.id,
    });
    expect(moved.status).toBe(400);
  });

  it('needs the page to be managed by the caller and Docs create in the target', async () => {
    const { api, target } = await setup();
    const both = await joinProjects(api, ['MKT', 'OPS']);
    const sourceOnly = await joinProjects(api, ['MKT']);
    const page = await createPage(api, { title: 'Runbook' });
    const own = (await documents(sourceOnly).post({ title: 'Mine' })).data!;
    const moveAs = (client: Client, documentId: number) =>
      documents(client)({ documentId }).move.post({ version: 1, projectId: target.id });

    expect((await moveAs(both, page.id)).status).toBe(403);
    expect((await moveAs(sourceOnly, own.id)).status).toBe(403);
    expect((await moveAs(api, page.id)).status).toBe(200);
  });
});
