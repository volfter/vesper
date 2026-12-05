import { router } from 'expo-router';

/**
 * Back that survives a cold entry (#25). A screen opened from a deep link, a
 * browser reload or a notification has no history behind it, and a bare
 * `router.back()` then throws `GO_BACK was not handled by any navigator`.
 * Falling back to the feed keeps the header arrow alive in every entry point.
 */
export function goBackOrHome(): void {
  if (router.canGoBack()) {
    router.back();
    return;
  }
  router.replace('/');
}
