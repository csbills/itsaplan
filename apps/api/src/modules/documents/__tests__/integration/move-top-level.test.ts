import { beforeEach, describe, expect, it } from 'bun:test';
import { authedApi, createProject } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';

describe('moving a document without a parent', () => {
  beforeEach(resetDb);

  // An MCP client that reads the optional parent as a plain integer can only leave it out.
  it('places the page at the top level of the target project', async () => {
    const owner = await signUpTestUser();
    const api = authedApi(owner.cookie);
    await createProject(api, { key: 'MKT', name: 'Marketing' });
    const ops = (await createProject(api, { key: 'OPS', name: 'Operations' })).data!;
    const docs = api.projects({ projectKey: 'MKT' }).documents;
    const parent = (await docs.post({ title: 'Parent' })).data!;
    const page = (await docs.post({ title: 'Page', parentId: parent.id })).data!;

    const res = await api.documents({ documentId: page.id }).move.post({
      projectId: ops.id,
      version: page.version,
    });

    expect(res.status).toBe(200);
    expect(res.data).toMatchObject({ projectId: ops.id, parentId: null });
  });
});
