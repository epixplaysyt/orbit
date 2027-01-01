import prisma from '@/utils/database';
import { withPermissionCheck } from '@/utils/permissionsManager';
import { loadQuotaReview } from '@/utils/quotaReview';
import type { NextApiRequest, NextApiResponse } from 'next';

export default withPermissionCheck(async (req: NextApiRequest, res: NextApiResponse) => {
  if (req.method !== 'GET') {
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }

  const workspaceGroupId = Number(req.query.id);
  const userId = (req as any).auth?.userId;

  if (!Number.isSafeInteger(workspaceGroupId) || workspaceGroupId <= 0) {
    return res.status(400).json({ success: false, error: 'Invalid workspace ID' });
  }

  if (!userId) {
    return res.status(401).json({ success: false, error: 'Not logged in' });
  }

  try {
    const requester = await prisma.user.findFirst({
      where: { userid: BigInt(userId) },
      select: {
        roles: {
          where: { workspaceGroupId },
          select: { permissions: true },
        },
        workspaceMemberships: {
          where: { workspaceGroupId },
          select: { isAdmin: true },
        },
      },
    });

    const isAdmin = requester?.workspaceMemberships.some((membership) => membership.isAdmin);
    const canManageQuotas =
      isAdmin ||
      requester?.roles.some((role) =>
        role.permissions.some((permission) =>
          ['create_quotas', 'delete_quotas'].includes(permission),
        ),
      );

    if (!canManageQuotas) {
      return res.status(403).json({ success: false, error: 'Missing quota-management permission' });
    }

    const review = await loadQuotaReview(workspaceGroupId);
    return res.status(200).json({ success: true, ...review });
  } catch (error) {
    console.error('Failed to load quota review:', error);
    return res.status(500).json({ success: false, error: 'Could not load quota review' });
  }
});
