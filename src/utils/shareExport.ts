import { Platform, Share } from 'react-native';

import { buildExportBundle } from '@/storage/localStore';
import { notifyAction } from '@/utils/confirm';

/**
 * Hands the JSON export to the OS: the clipboard on web, the native share
 * sheet everywhere else. Used by the account sheet and the settings screen.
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
        // Clipboard access can be denied; the notice still explains the export.
      }
    }
    notifyAction('Экспорт готов', 'JSON скопирован в буфер обмена.');
    return;
  }

  await Share.share({ message: payload, title: 'Vesper · экспорт данных' });
}
