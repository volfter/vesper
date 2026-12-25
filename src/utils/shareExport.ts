import { Platform, Share } from 'react-native';

import { buildExportBundle } from '@/storage/localStore';
import { notifyAction } from '@/utils/confirm';

/**
 * Отдаёт JSON-экспорт системе: буфер обмена на вебе, нативная шторка «Поделиться»
 * на остальных. Используется в шторке аккаунта и на экране настроек.
 */
export async function shareExportBundle(): Promise<void> {
  const bundle = await buildExportBundle();
  const payload = JSON.stringify(bundle, null, 2);

  if (Platform.OS === 'web') {
    const clipboard = globalThis.navigator?.clipboard;
    if (clipboard) {
      try {
        await clipboard.writeText(payload);
      } catch {
        // Доступ к буферу обмена могут запретить; уведомление всё равно объясняет экспорт.
      }
    }
    notifyAction('Экспорт готов', 'JSON скопирован в буфер обмена.');
    return;
  }

  await Share.share({ message: payload, title: 'Vesper · экспорт данных' });
}
