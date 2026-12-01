import { z } from 'zod';

const profileIdSchema = z.string().min(1).refine((value) => value.trim() === value);

const validRequest = (request) => {
  if (request.permission !== 'media' || request.isLocalRenderer !== true
    || request.isMainFrame !== true || request.isRegularIntegratedPage !== true
    || request.isAgentControlled !== false || request.isIsolatedSpace !== false
    || !request.documentId || !Array.isArray(request.requestedMediaTypes)
    || request.requestedMediaTypes.length === 0
    || request.requestedMediaTypes.some((device) => device !== 'audio' && device !== 'video')
    || new Set(request.requestedMediaTypes).size !== request.requestedMediaTypes.length) return null;
  try {
    const url = new URL(request.requestingUrl);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    return url.origin;
  } catch {
    return null;
  }
};

const permits = (state, request, origin) => state?.isForeground === true
  && state.documentId === request.documentId
  && (state.origin === undefined || state.origin === origin)
  && (!request.requestedMediaTypes.includes('video') || state.cameraEnabled === true)
  && (!request.requestedMediaTypes.includes('audio') || state.microphoneEnabled === true);

export const createBrowserPanelMediaPermissionCoordinator = ({ readLiveState, promptForPermission, readDecision, writeDecision }) => {
  let pending = false;
  return {
    async requestPermission(request) {
      const origin = validRequest(request);
      if (!origin || pending) return false;
      const remembered = readDecision !== undefined || writeDecision !== undefined;
      if (remembered && (readDecision === undefined || writeDecision === undefined
        || !profileIdSchema.safeParse(request.profileId).success)) return false;
      const profileId = request.profileId;
      const documentId = request.documentId;
      const requestingUrl = request.requestingUrl;
      const devices = [...request.requestedMediaTypes];
      const unchanged = () => validRequest(request) === origin
        && request.profileId === profileId && request.documentId === documentId
        && request.requestingUrl === requestingUrl
        && request.requestedMediaTypes.length === devices.length
        && devices.every((device, index) => request.requestedMediaTypes[index] === device);
      const eligible = async () => {
        if (!unchanged()) return false;
        const state = await readLiveState(request);
        return unchanged() && permits(state, request, origin)
          && (state.profileId === undefined || state.profileId === profileId);
      };
      pending = true;
      try {
        if (!await eligible()) return false;
        const missing = [];
        if (remembered) {
          for (const device of devices) {
            const decision = await readDecision({ profileId, origin, device });
            if (!unchanged() || (decision !== null && decision !== 'allow' && decision !== 'deny')) return false;
            if (decision === 'deny') return false;
            if (decision === null) missing.push(device);
          }
          if (missing.length === 0) return await eligible();
        } else {
          missing.push(...devices);
        }
        const approved = await promptForPermission({ origin, devices: [...missing] });
        if ((approved !== true && approved !== false) || !await eligible()) return false;
        if (remembered) {
          for (const device of missing) {
            await writeDecision({ profileId, origin, device, decision: approved ? 'allow' : 'deny' });
            if (!await eligible()) return false;
          }
        }
        return approved;
      } catch {
        return false;
      } finally {
        pending = false;
      }
    },
  };
};
