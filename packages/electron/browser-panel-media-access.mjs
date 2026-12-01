import { createBrowserPanelMediaPermissionCoordinator } from './browser-panel-media.mjs';
import { readBrowserProfileMediaDecision } from './browser-profile-media-decisions.mjs';
import { readBrowserProfileMediaSettings } from './browser-profile-media-settings.mjs';

export const createBrowserPanelMediaAccess = ({ readContext, readSettings, writeDecision, promptForPermission }) => {
  let pending = false;

  return {
    async requestPermission(contents, permission, details) {
      if (pending) return false;
      pending = true;
      try {
        const context = readContext(contents);
        const requestingUrl = details?.requestingUrl;
        const devices = Array.isArray(details?.mediaTypes) ? [...details.mediaTypes] : [];
        const profileId = context?.profileId;
        const documentId = context?.documentId;
        const origin = context?.origin;
        const eligible = () => {
          try {
            const current = readContext(contents);
            const settings = readBrowserProfileMediaSettings(readSettings(), profileId);
            const url = new URL(requestingUrl);
            return (url.protocol === 'http:' || url.protocol === 'https:') && url.origin === origin
              && details?.isMainFrame === true && details.requestingUrl === requestingUrl
              && Array.isArray(details.mediaTypes) && details.mediaTypes.length === devices.length
              && devices.every((device, index) => details.mediaTypes[index] === device)
              && current?.profileId === profileId && current?.documentId === documentId
              && current?.origin === origin && current?.isLocalRenderer === true
              && current?.isRegularIntegratedPage === true && current?.isAgentControlled === false
              && current?.isIsolatedSpace === false && current?.isForeground === true
              && (!devices.includes('video') || settings.camera === true)
              && (!devices.includes('audio') || settings.microphone === true);
          } catch {
            return false;
          }
        };
        const coordinator = createBrowserPanelMediaPermissionCoordinator({
          readLiveState: () => ({
            isForeground: eligible(), documentId, profileId, origin,
            cameraEnabled: true, microphoneEnabled: true,
          }),
          readDecision: (query) => readBrowserProfileMediaDecision(readSettings(), query),
          writeDecision: (query) => writeDecision(query, eligible),
          promptForPermission: (request) => promptForPermission(request, contents),
        });
        const request = {
          permission, requestingUrl, requestedMediaTypes: devices, profileId, documentId,
          isMainFrame: details?.isMainFrame === true,
          isLocalRenderer: context?.isLocalRenderer,
          isRegularIntegratedPage: context?.isRegularIntegratedPage,
          isAgentControlled: context?.isAgentControlled,
          isIsolatedSpace: context?.isIsolatedSpace,
        };
        return await coordinator.requestPermission(request);
      } catch {
        return false;
      } finally {
        pending = false;
      }
    },
  };
};
