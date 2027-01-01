import { parseRobloxId } from '@/utils/publicApi';
import { isQuotaId, withQuotaKey } from '@/utils/quotaApi';
import { loadQuotaReview } from '@/utils/quotaReview';

export default withQuotaKey(['GET'], async (req, res, workspaceId) => {
  const { quotaId, userId } = req.query;
  const memberId = parseRobloxId(userId);
  if (userId !== undefined && !memberId) {
    return res.status(400).json({ success: false, error: 'Invalid userId' });
  }
  if (quotaId !== undefined && !isQuotaId(quotaId)) {
    return res.status(400).json({ success: false, error: 'Invalid quotaId' });
  }
  const review = await loadQuotaReview(workspaceId, { userId: memberId ?? undefined, quotaId });
  if (memberId && !review.members.length) {
    return res.status(404).json({ success: false, error: 'Member not found' });
  }
  const members = quotaId
    ? review.members.filter((member) => member.quotaCount > 0)
    : review.members;
  return res.status(200).json({ success: true, periodStart: review.periodStart, members });
});
