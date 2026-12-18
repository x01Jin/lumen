import { ElectronPlatform } from './electron';
import { WebPlatform } from './web';
import type { Platform } from './types';

export type {
  AppUpdateState,
  LumenDesktopBridge,
  Platform,
  PlatformCapabilities,
  PlatformUpdater,
  ProxyRequestOptions,
  ProxyResponse,
  UpdateChannel,
  VerifySourceOptions,
  VerifySourceResult,
  WebviewFetchResult,
} from './types';

function createPlatform(): Platform {
  if (typeof window !== 'undefined' && window.lumenDesktop) {
    return new ElectronPlatform(window.lumenDesktop);
  }
  return new WebPlatform();
}

export const platform: Platform = createPlatform();
