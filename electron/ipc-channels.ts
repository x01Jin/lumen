export const IPC_CHANNELS = {
  APP_GET_VERSION: 'lumen:app:get-version',
  APP_OPEN_EXTERNAL: 'lumen:app:open-external',
  APP_SET_WAKE_LOCK: 'lumen:app:set-wake-lock',
  NET_PROXY_FETCH: 'lumen:net:proxy-fetch',
  NET_VERIFY_SOURCE: 'lumen:net:verify-source',
  NET_WEBVIEW_FETCH: 'lumen:net:webview-fetch',
  NET_CLEAR_SESSION: 'lumen:net:clear-session',
  UPDATER_GET_STATE: 'lumen:updater:get-state',
  UPDATER_CHECK: 'lumen:updater:check',
  UPDATER_DOWNLOAD: 'lumen:updater:download',
  UPDATER_INSTALL: 'lumen:updater:install',
  UPDATER_SET_CHANNEL: 'lumen:updater:set-channel',
  UPDATER_STATE_EVENT: 'lumen:updater:state-event',
} as const;

export const SOURCES_PARTITION = 'persist:lumen-sources';
export const MEDIA_SCHEME = 'lumen-media';
