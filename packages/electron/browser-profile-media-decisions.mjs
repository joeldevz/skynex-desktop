import { browserProfilePartition } from './browser-profile-partition.mjs';
import { z } from 'zod';

const decisionKeySchema = z.object({
  profileId: z.string().refine((profileId) => {
    if (profileId === 'main') return true;
    try { browserProfilePartition(profileId); return true; } catch { return false; }
  }),
  origin: z.string().refine((origin) => {
    try {
      const url = new URL(origin);
      return ['http:', 'https:'].includes(url.protocol) && url.origin === origin;
    } catch { return false; }
  }),
  device: z.enum(['audio', 'video']),
});

const decisionSchema = decisionKeySchema.extend({ decision: z.enum(['allow', 'deny']) });
const validKey = (key) => decisionKeySchema.safeParse(key).success;

const validRecord = (record) => decisionSchema.safeParse(record).success;

const sameKey = (a, b) => a.profileId === b.profileId && a.origin === b.origin && a.device === b.device;

export const readBrowserProfileMediaDecision = (root, key) => {
  if (!key || !validKey(key) || !Array.isArray(root?.browserProfileMediaDecisions)) return null;
  const matches = root.browserProfileMediaDecisions.filter((record) => validRecord(record) && sameKey(record, key));
  if (matches.some((record) => record.decision === 'deny')) return 'deny';
  return matches.length ? 'allow' : null;
};

export const updateBrowserProfileMediaDecision = (root, record) => {
  if (!record || !validKey(record) || !['allow', 'deny'].includes(record.decision)) {
    throw new Error('Invalid browser profile media decision');
  }
  const records = Array.isArray(root?.browserProfileMediaDecisions) ? root.browserProfileMediaDecisions : [];
  return {
    ...root,
    browserProfileMediaDecisions: [
      ...records.filter((item) => validRecord(item) && !sameKey(item, record)),
      { profileId: record.profileId, origin: record.origin, device: record.device, decision: record.decision },
    ],
  };
};
