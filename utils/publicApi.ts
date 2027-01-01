import type { APIRequest } from '@/lib/withAuth';

import prisma from './database';

export function parseRobloxId(value: unknown): bigint | null {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  if (!/^\d{1,16}$/.test(String(value))) return null;

  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? BigInt(parsed) : null;
}

export async function isWorkspaceMember(workspaceGroupId: number, userId: bigint) {
  const member = await prisma.workspaceMember.findUnique({
    where: { workspaceGroupId_userId: { workspaceGroupId, userId } },
    select: { userId: true },
  });
  return Boolean(member);
}

export async function apiKeyHasPermission(
  req: APIRequest,
  workspaceGroupId: number,
  permission: string | string[],
): Promise<boolean> {
  if (!req.apiKey) return false;

  const member = await prisma.workspaceMember.findUnique({
    where: {
      workspaceGroupId_userId: { workspaceGroupId, userId: req.apiKey.createdById },
    },
    select: {
      isAdmin: true,
      user: {
        select: { roles: { where: { workspaceGroupId }, select: { permissions: true } } },
      },
    },
  });
  if (!member) return false;

  const permissions = Array.isArray(permission) ? permission : [permission];
  return (
    Boolean(member.isAdmin) ||
    member.user.roles.some((role) => permissions.some((name) => role.permissions.includes(name)))
  );
}

export function missingPermissionError(permission: string) {
  return `API key creator is missing the ${permission} permission`;
}
