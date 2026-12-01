import { z } from 'zod';

const BROWSER_PROFILE_PARTITION_PREFIX = 'persist:openchamber-browser-profile:';
const profileIdSchema = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
const profilePartitionSchema = z.string().startsWith(BROWSER_PROFILE_PARTITION_PREFIX);

export const browserProfilePartition = (profileId) => {
  const parsed = profileIdSchema.safeParse(profileId);
  if (!parsed.success) throw new Error('Invalid browser profile ID');
  return `${BROWSER_PROFILE_PARTITION_PREFIX}${parsed.data}`;
};

export const browserProfileIdFromPartition = (partition) => {
  const parsed = profilePartitionSchema.safeParse(partition);
  if (!parsed.success) return null;
  const profileId = profileIdSchema.safeParse(parsed.data.slice(BROWSER_PROFILE_PARTITION_PREFIX.length));
  return profileId.success ? profileId.data : null;
};
