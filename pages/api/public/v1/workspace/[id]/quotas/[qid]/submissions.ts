import prisma from '@/utils/database';
import { logAudit } from '@/utils/logs';
import { isWorkspaceMember, parseRobloxId } from '@/utils/publicApi';
import { isQuotaId, withQuotaKey } from '@/utils/quotaApi';
import { getQuotaForMemberOrThrow, memberHasQuotaAssignment } from '@/utils/quotaCustomEligibility';
import { reviewCustomQuota, submitCustomQuota } from '@/utils/quotaSubmissions';
import { isUserBanned } from '@/utils/workspaceBans';

export default withQuotaKey(['GET', 'POST', 'PATCH'], async (req, res, workspaceId, actorId) => {
  const { qid } = req.query;
  if (!isQuotaId(qid)) {
    return res.status(400).json({ success: false, error: 'Invalid quota ID' });
  }

  const result = await getQuotaForMemberOrThrow(workspaceId, qid, { mustBeCustom: true });
  if ('error' in result) {
    return res.status(404).json({ success: false, error: result.error });
  }

  if (req.method === 'GET') {
    const submissions = await prisma.quotaCustomCompletion.findMany({
      where: {
        quotaId: qid,
        status: 'pending',
        user: { workspaceMemberships: { some: { workspaceGroupId: workspaceId } } },
      },
      select: { id: true, userId: true, submittedAt: true, user: { select: { username: true } } },
      orderBy: { submittedAt: 'asc' },
    });
    return res.status(200).json({ success: true, submissions });
  }

  const userId = parseRobloxId(req.body?.userId);
  if (!userId) return res.status(400).json({ success: false, error: 'Invalid userId' });
  const decision = req.body.decision;
  const reviewing = req.method === 'PATCH';
  if (reviewing && decision !== 'approve' && decision !== 'deny') {
    return res.status(400).json({ success: false, error: 'Expected decision approve or deny' });
  }
  if (!(await isWorkspaceMember(workspaceId, userId))) {
    return res.status(404).json({ success: false, error: 'Member not found' });
  }
  if (
    (await isUserBanned(workspaceId, userId)) ||
    !(await memberHasQuotaAssignment(workspaceId, userId, result.quota))
  ) {
    return res.status(403).json({ success: false, error: 'Member is ineligible for this quota' });
  }

  const completion = reviewing
    ? await reviewCustomQuota(qid, userId, actorId, decision)
    : await submitCustomQuota(qid, userId);
  if (!completion) {
    return res.status(409).json({
      success: false,
      error: reviewing ? 'No pending submission' : 'Already submitted or approved',
    });
  }

  const action = reviewing ? decision : 'submit';
  await logAudit(workspaceId, actorId, 'activity.quota.custom_' + action, 'quota:' + qid, {
    quotaId: qid,
    memberUserId: String(userId),
    apiKeyId: req.apiKey?.id,
    status: completion.status,
  });
  return res.status(200).json({ success: true, completion });
});
