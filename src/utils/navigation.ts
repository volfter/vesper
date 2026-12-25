import { router } from 'expo-router';

/**
 * Назад, который переживает холодный вход (#25). У экрана, открытого по
 * диплинку, перезагрузке браузера или уведомлению, нет истории позади, и голый
 * `router.back()` бросает `GO_BACK was not handled by any navigator`.
 * Фолбэк на ленту держит стрелку в шапке живой в любой точке входа.
 */
export function goBackOrHome(): void {
  if (router.canGoBack()) {
    router.back();
    return;
  }
  router.replace('/');
}
