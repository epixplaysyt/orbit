// Run on a disposable database using the instructions in QUOTA-API.md.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import submissions from '../pages/api/public/v1/workspace/[id]/quotas/[qid]/submissions';
import list from '../pages/api/public/v1/workspace/[id]/quotas/index';
import review from '../pages/api/public/v1/workspace/[id]/quotas/review';
import db from '../utils/database';

test('public quota API checks access, progress and concurrent submission state changes', async (t) => {
  assert.ok(process.env.QUOTA_TEST_DATABASE_URL);
  assert.equal(process.env.DATABASE_URL, process.env.QUOTA_TEST_DATABASE_URL);
  t.after(() => db.$disconnect());

  const key = 'orbit_' + randomUUID();
  const readerKey = 'orbit_' + randomUUID();
  await db.workspace.createMany({ data: [{ groupId: 101 }, { groupId: 102 }] });
  await db.user.createMany({ data: [1n, 2n, 3n].map((userid) => ({ userid })) });
  await db.workspaceMember.createMany({
    data: [1n, 2n, 3n].map((userId) => ({ userId, workspaceGroupId: 101, isAdmin: userId === 1n })),
  });
  await db.apiKey.createMany({
    data: [key, readerKey].map((token, i) => ({
      key: token,
      id: randomUUID(),
      name: 'integration',
      workspaceGroupId: 101,
      createdById: BigInt(i + 1),
    })),
  });
  const custom = await db.quota.create({
    data: {
      type: 'custom',
      name: 'Training',
      workspaceGroupId: 101,
      quotaUsers: { create: { userId: 2n } },
    },
  });
  const other = await db.quota.create({
    data: { type: 'custom', name: 'Other', workspaceGroupId: 102 },
  });
  const mins = await db.quota.create({
    data: {
      type: 'mins',
      name: 'Activity',
      value: 60,
      workspaceGroupId: 101,
      quotaUsers: { create: { userId: 2n } },
    },
  });
  await db.activityAdjustment.create({
    data: { actorId: 1n, userId: 2n, workspaceGroupId: 101, minutes: 30 },
  });

  async function call(handler, method, query = {}, body = {}, token = key) {
    const req = {
      method,
      query: { id: '101', ...query },
      headers: { authorization: 'Bearer ' + token },
      body,
    };
    const res = {
      setHeader() {},
      status(code) {
        this.code = code;
        return this;
      },
      json(value) {
        this.data = JSON.parse(JSON.stringify(value));
      },
    };
    await handler(req, res);
    return res;
  }

  const path = { qid: custom.id };
  const member = { userId: '2' };
  const decide = (decision) =>
    call(submissions, 'PATCH', path, { ...member, decision, reviewerId: '3' });
  assert.equal((await call(list, 'GET', {}, {}, 'bad')).code, 401);
  assert.equal((await call(list, 'GET', { id: '102' })).code, 401);
  assert.equal((await call(list, 'GET')).data.quotas.length, 2);
  assert.equal((await call(review, 'GET', {}, {}, readerKey)).code, 403);
  await db.role.create({
    data: {
      name: 'Reviewer',
      workspaceGroupId: 101,
      permissions: ['delete_quotas'],
      groupRoles: [],
      members: { connect: { userid: 2n } },
    },
  });
  assert.equal((await call(review, 'GET', {}, {}, readerKey)).code, 200);
  assert.equal((await call(review, 'GET', { userId: 'abc' })).code, 400);
  assert.equal((await call(review, 'GET', { userId: '4' })).code, 404);
  const progress = await call(review, 'GET', { ...member, quotaId: mins.id });
  assert.equal(progress.data.members.length, 1);
  assert.equal(progress.data.members[0].quotas[0].percentage, 50);
  assert.equal((await call(submissions, 'GET', { qid: other.id })).code, 404);
  assert.equal((await call(submissions, 'POST', { qid: mins.id }, member)).code, 404);
  assert.equal((await call(submissions, 'POST', path, { userId: '3' })).code, 403);
  assert.equal((await call(submissions, 'DELETE', path)).code, 405);
  assert.equal((await decide('invalid')).code, 400);
  assert.equal((await decide('approve')).code, 409);
  const attempts = await Promise.all(
    [key, readerKey].map((token) => call(submissions, 'POST', path, member, token)),
  );
  assert.deepEqual(attempts.map((r) => r.code).sort(), [200, 409]);
  assert.equal((await call(submissions, 'GET', path)).data.submissions[0].userId, '2');
  assert.equal(
    (await call(submissions, 'PATCH', path, { ...member, decision: 'approve' }, readerKey)).code,
    403,
  );
  assert.equal((await decide('deny')).data.completion.status, 'denied');
  const retry = await call(submissions, 'POST', path, member, readerKey);
  assert.equal(retry.data.completion.reviewedAt, null);
  const approvals = await Promise.all([decide('approve'), decide('approve')]);
  assert.deepEqual(approvals.map((r) => r.code).sort(), [200, 409]);
  assert.equal(approvals.find((r) => r.code === 200).data.completion.reviewedByUserId, '1');
  assert.equal((await call(submissions, 'POST', path, member)).code, 409);
  assert.deepEqual((await call(submissions, 'GET', path)).data.submissions, []);
  assert.equal(
    await db.auditLog.count({
      where: { workspaceGroupId: 101, action: 'activity.quota.custom_approve', userId: 1n },
    }),
    1,
  );
  const report = await call(review, 'GET', { quotaId: custom.id });
  assert.equal(report.data.members.length, 1);
  assert.equal(report.data.members[0].completionStatus, 'complete');
});
