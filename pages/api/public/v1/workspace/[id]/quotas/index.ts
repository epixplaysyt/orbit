import prisma from '@/utils/database';
import { withQuotaKey } from '@/utils/quotaApi';

export default withQuotaKey(['GET'], async (_req, res, workspaceGroupId) => {
  const quotas = await prisma.quota.findMany({
    where: { workspaceGroupId },
    select: { id: true, name: true, description: true, type: true, value: true, sessionType: true },
    orderBy: [{ name: 'asc' }, { id: 'asc' }],
  });
  return res.status(200).json({ success: true, quotas });
});
