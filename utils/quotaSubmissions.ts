import prisma from './database';

// The unique (quotaId, userId) constraint protects first submissions. Conditional
// updates keep simultaneous dashboard and API requests from overwriting a decision.
export async function submitCustomQuota(quotaId: string, userId: bigint) {
  const where = { quotaId_userId: { quotaId, userId } };
  const previous = await prisma.quotaCustomCompletion.findUnique({
    where,
    select: { id: true, status: true },
  });

  if (previous && previous.status !== 'denied') return null;

  try {
    if (!previous) {
      return await prisma.quotaCustomCompletion.create({
        data: { quotaId, userId, status: 'pending' },
      });
    }
    return await prisma.quotaCustomCompletion.update({
      where: { id: previous.id, status: 'denied' },
      data: {
        status: 'pending',
        submittedAt: new Date(),
        reviewedAt: null,
        reviewedByUserId: null,
      },
    });
  } catch (error) {
    if (isConflict(error)) return null;
    throw error;
  }
}

export async function reviewCustomQuota(
  quotaId: string,
  userId: bigint,
  reviewerId: bigint,
  decision: 'approve' | 'deny',
) {
  try {
    return await prisma.quotaCustomCompletion.update({
      where: { quotaId_userId: { quotaId, userId }, status: 'pending' },
      data: {
        status: decision === 'approve' ? 'approved' : 'denied',
        reviewedAt: new Date(),
        reviewedByUserId: reviewerId,
      },
      include: { user: { select: { userid: true, username: true, picture: true } } },
    });
  } catch (error) {
    if (isConflict(error)) return null;
    throw error;
  }
}

function isConflict(error: unknown) {
  return (
    error instanceof Error && 'code' in error && (error.code === 'P2002' || error.code === 'P2025')
  );
}
