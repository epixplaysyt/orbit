import { withKey, type APIRequest } from '@/lib/withAuth';
import type { NextApiResponse } from 'next';

import { apiKeyHasPermission, isWorkspaceMember, parseRobloxId } from './publicApi';
import { isUserBanned } from './workspaceBans';

export function isQuotaId(value: unknown): value is string {
  return typeof value === 'string' && /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(value);
}

type QuotaHandler = (
  req: APIRequest,
  res: NextApiResponse,
  workspaceId: number,
  actorId: bigint,
) => Promise<void>;

export function withQuotaKey(methods: string[], handler: QuotaHandler) {
  return withKey(async (req: APIRequest, res) => {
    res.setHeader('Cache-Control', 'private, no-store');
    if (!req.method || !methods.includes(req.method)) {
      res.setHeader('Allow', methods.join(', '));
      return res.status(405).json({ success: false, error: 'Method not allowed' });
    }
    const workspaceId = Number(req.query.id);
    if (
      typeof req.query.id !== 'string' ||
      !/^[1-9]\d*$/.test(req.query.id) ||
      workspaceId > 2147483647
    ) {
      return res.status(400).json({ success: false, error: 'Invalid workspace ID' });
    }
    if (!req.apiKey) return res.status(401).json({ success: false, error: 'API key required' });

    try {
      const actorId = req.apiKey.createdById;
      const selfSubmit = req.method === 'POST' && parseRobloxId(req.body?.userId) === actorId;
      const allowed = selfSubmit
        ? await isWorkspaceMember(workspaceId, actorId)
        : await apiKeyHasPermission(
            req,
            workspaceId,
            req.method === 'GET' ? ['create_quotas', 'delete_quotas'] : 'create_quotas',
          );
      if (!allowed || (await isUserBanned(workspaceId, actorId))) {
        return res.status(403).json({ success: false, error: 'Insufficient quota permissions' });
      }
      await handler(req, res, workspaceId, actorId);
    } catch (error) {
      console.error('Quota API request failed', error);
      return res.status(500).json({ success: false, error: 'Quota request failed' });
    }
  });
}
