import { browser } from 'wxt/browser';
import { ensureCleanupAlarm, handleBadgeMessage, handleCleanupAlarm } from '../lib/background';
import { disableExpiredRules } from '../lib/storage';

export default defineBackground(() => {
  browser.runtime.onInstalled.addListener(() => {
    void ensureCleanupAlarm();
    void disableExpiredRules();
  });

  browser.runtime.onStartup.addListener(() => {
    void ensureCleanupAlarm();
    void disableExpiredRules();
  });

  browser.alarms.onAlarm.addListener((alarm) => {
    void handleCleanupAlarm(alarm);
  });

  browser.runtime.onMessage.addListener((message, sender) => {
    void handleBadgeMessage(message, sender);
    return undefined;
  });
});
