import type { Prisma } from '@prisma/client';

export {
  apiKeyHasPermission,
  isWorkspaceMember,
  missingPermissionError,
  parseRobloxId,
} from './publicApi';

export const LOGBOOK_CREATE_PERMISSIONS = {
  note: 'logbook_note',
  warning: 'logbook_warning',
  promotion: 'logbook_promotion',
  demotion: 'logbook_demotion',
  termination: 'logbook_termination',
} as const;

export type LogbookCreateType = keyof typeof LOGBOOK_CREATE_PERMISSIONS;

export const LOGBOOK_CREATE_TYPES = Object.keys(LOGBOOK_CREATE_PERMISSIONS) as LogbookCreateType[];

export const LOGBOOK_TYPES: string[] = [...LOGBOOK_CREATE_TYPES, 'rank_change'];

export const logbookEntryInclude = {
  admin: { select: { userid: true, username: true } },
} satisfies Prisma.userBookInclude;

type LogbookEntry = Prisma.userBookGetPayload<{ include: typeof logbookEntryInclude }>;

type LogbookAttachment = { name: string; mime: string; size: number; dataUrl: string };

export function isLogbookCreateType(value: unknown): value is LogbookCreateType {
  return typeof value === 'string' && (LOGBOOK_CREATE_TYPES as string[]).includes(value);
}

function parseReason(reason: string): { text: string; attachments: LogbookAttachment[] } {
  try {
    const parsed = JSON.parse(reason);
    if (parsed && typeof parsed === 'object' && typeof parsed.text === 'string') {
      return {
        text: parsed.text,
        attachments: Array.isArray(parsed.attachments) ? parsed.attachments.filter(Boolean) : [],
      };
    }
  } catch {
    return { text: reason, attachments: [] };
  }
  return { text: reason, attachments: [] };
}

export function formatLogbookEntry(
  entry: LogbookEntry,
  { includeAttachmentData = false }: { includeAttachmentData?: boolean } = {},
) {
  const { text, attachments } = parseReason(entry.reason);

  return {
    id: entry.id,
    userId: Number(entry.userId),
    type: entry.type,
    text,
    attachments: attachments.map(({ name, mime, size, dataUrl }) => ({
      name,
      mime,
      size,
      ...(includeAttachmentData && { dataUrl }),
    })),
    admin: {
      userId: Number(entry.admin.userid),
      username: entry.admin.username,
    },
    rankBefore: entry.rankBefore,
    rankAfter: entry.rankAfter,
    rankNameBefore: entry.rankNameBefore,
    rankNameAfter: entry.rankNameAfter,
    redacted: Boolean(entry.redacted),
    redactedBy: entry.redactedBy === null ? null : Number(entry.redactedBy),
    redactedAt: entry.redactedAt,
    createdAt: entry.createdAt,
    updatedAt: entry.updatedAt,
  };
}
