import { Check, Pencil, Plus, Trash2, X } from 'lucide-react-native';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import type { Theme } from '@/theme';
import { glassBackdropFilter, radius, sheetFrame, spacing, typography, useResponsive } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import { hapticSelection, hapticWarning } from '@/utils/haptics';

import { AnimatedDialog } from './AnimatedSheet';
import { ConfirmDialog } from './ConfirmDialog';
import { GlassBackdrop } from './GlassSurface';
import { KeyboardAwareView } from './KeyboardAwareView';

interface CategoryManagerSheetProps {
  categories: readonly string[];
  /** Adds a tab and selects it in the form; returns an error text on failure. */
  onAdd: (name: string) => string | null;
  /** Renames a tab and every payment under it; returns an error on failure. */
  onRename: (from: string, to: string) => string | null;
  onRemove: (name: string) => void;
  onClose: () => void;
}

/**
 * Category editor stacked over the payment form: adding, renaming and deleting
 * tabs never closes the form, so the typed title and amount stay in place.
 */
export function CategoryManagerSheet({
  categories,
  onAdd,
  onRename,
  onRemove,
  onClose,
}: CategoryManagerSheetProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const responsive = useResponsive();
  /** BWR and dark-mono: the inverse plus plate would glare on the void. */
  const isDarkMono = theme.variant === 'mono' && theme.isDark;

  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);

  const submitAdd = () => {
    const failure = onAdd(draft);
    if (failure !== null) {
      setError(failure);
      return;
    }
    hapticSelection();
    setDraft('');
    setError(null);
  };

  const startEdit = (name: string) => {
    hapticSelection();
    setEditing(name);
    setEditDraft(name);
    setEditError(null);
  };

  const submitEdit = () => {
    if (editing === null) {
      return;
    }
    const failure = onRename(editing, editDraft);
    if (failure !== null) {
      setEditError(failure);
      return;
    }
    hapticSelection();
    setEditing(null);
    setEditError(null);
  };

  const confirmDelete = () => {
    if (pendingDelete !== null) {
      onRemove(pendingDelete);
    }
    setPendingDelete(null);
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={[styles.overlay, { padding: responsive.gutter }]}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Закрыть управление категориями"
        />

        <KeyboardAwareView style={[sheetFrame(responsive, 420), styles.keyboard]}>
          <AnimatedDialog style={styles.card} accessibilityViewIsModal>
            <GlassBackdrop tone="sheet" radius={theme.cardRadius} corners="all" />
            <View style={styles.header}>
              <View style={styles.headerText}>
                <Text style={styles.title}>Категории</Text>
                <Text style={styles.subtitle}>
                  Справочник категорий для платежей периода
                </Text>
              </View>
              <Pressable
                onPress={onClose}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="Готово"
                style={({ pressed }) => [styles.closeButton, pressed && styles.pressed]}
              >
                <X size={15} color={theme.colors.textSecondary} strokeWidth={2.4} />
              </Pressable>
            </View>

            <View style={styles.addRow}>
              <View style={[styles.inputShell, error ? styles.inputError : null]}>
                <TextInput
                  value={draft}
                  onChangeText={(text) => {
                    setDraft(text);
                    if (error) {
                      setError(null);
                    }
                  }}
                  onSubmitEditing={submitAdd}
                  placeholder="Новая категория"
                  placeholderTextColor={theme.colors.textMuted}
                  maxLength={32}
                  autoCorrect={false}
                  returnKeyType="done"
                  accessibilityLabel="Название новой категории"
                  style={styles.input}
                />
              </View>
              <Pressable
                onPress={submitAdd}
                accessibilityRole="button"
                accessibilityLabel="Добавить категорию"
                style={({ pressed }) => [
                  styles.addButton,
                  isDarkMono ? styles.addButtonMono : null,
                  pressed && styles.pressed,
                ]}
              >
                <Plus
                  size={18}
                  color={isDarkMono ? theme.colors.textPrimary : theme.colors.textOnAccent}
                  strokeWidth={3}
                />
              </Pressable>
            </View>
            {error ? <Text style={styles.error}>{error}</Text> : null}

            <ScrollView
              style={styles.list}
              contentContainerStyle={styles.listContent}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              {categories.length > 0 ? (
                <View style={styles.listCard}>
                  {categories.map((name, index) => {
                    const isEditing = editing === name;
                    return (
                      <View key={name}>
                        {index > 0 ? <View style={styles.separator} /> : null}
                        <View style={styles.row}>
                          {isEditing ? (
                            <>
                              <View
                                style={[styles.inputShell, styles.rowInput, editError ? styles.inputError : null]}
                              >
                                <TextInput
                                  value={editDraft}
                                  onChangeText={(text) => {
                                    setEditDraft(text);
                                    if (editError) {
                                      setEditError(null);
                                    }
                                  }}
                                  onSubmitEditing={submitEdit}
                                  autoFocus
                                  maxLength={32}
                                  autoCorrect={false}
                                  returnKeyType="done"
                                  accessibilityLabel={`Новое название категории ${name}`}
                                  style={styles.input}
                                />
                              </View>
                              <Pressable
                                onPress={submitEdit}
                                hitSlop={6}
                                accessibilityRole="button"
                                accessibilityLabel="Сохранить название"
                                style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
                              >
                                <Check size={16} color={theme.colors.accent} strokeWidth={2.6} />
                              </Pressable>
                              <Pressable
                                onPress={() => {
                                  hapticSelection();
                                  setEditing(null);
                                  setEditError(null);
                                }}
                                hitSlop={6}
                                accessibilityRole="button"
                                accessibilityLabel="Отменить переименование"
                                style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
                              >
                                <X size={16} color={theme.colors.textMuted} strokeWidth={2.4} />
                              </Pressable>
                            </>
                          ) : (
                            <>
                              <Text style={styles.rowTitle} numberOfLines={1}>
                                {name}
                              </Text>
                              <Pressable
                                onPress={() => startEdit(name)}
                                hitSlop={6}
                                accessibilityRole="button"
                                accessibilityLabel={`Переименовать категорию ${name}`}
                                style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
                              >
                                <Pencil size={15} color={theme.colors.textSecondary} strokeWidth={2.2} />
                              </Pressable>
                              <Pressable
                                onPress={() => {
                                  hapticWarning();
                                  setPendingDelete(name);
                                }}
                                hitSlop={6}
                                accessibilityRole="button"
                                accessibilityLabel={`Удалить категорию ${name}`}
                                style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
                              >
                                <Trash2 size={15} color={theme.colors.danger} strokeWidth={2.2} />
                              </Pressable>
                            </>
                          )}
                        </View>
                      </View>
                    );
                  })}
                </View>
              ) : null}

              {editError ? <Text style={styles.error}>{editError}</Text> : null}
              {categories.length === 0 ? (
                <Text style={styles.hint}>
                  Категорий пока нет. Всё, что без категории, живёт во вкладке «Платежи».
                </Text>
              ) : null}
            </ScrollView>
          </AnimatedDialog>
        </KeyboardAwareView>
      </View>

      <ConfirmDialog
        visible={pendingDelete !== null}
        title="Удалить категорию?"
        message={
          pendingDelete === null
            ? undefined
            : `«${pendingDelete}» исчезнет из вкладок, а её платежи вернутся в «Без категории».`
        }
        confirmLabel="Удалить"
        cancelLabel="Оставить"
        onConfirm={confirmDelete}
        onCancel={() => setPendingDelete(null)}
      />
    </Modal>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    overlay: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.overlay,
    },
    keyboard: {
      maxHeight: '78%',
    },
    card: {
      borderRadius:
        theme.variant === 'mono'
          ? theme.sheetRadius
          : theme.variant === 'glass'
            ? theme.cardRadius
            : radius.lg,
      borderWidth: 1,
      borderColor:
        theme.variant === 'mono'
          ? theme.colors.monoInputBorder
          : theme.variant === 'glass'
            ? theme.colors.glassBorderStrong
            : theme.colors.sheetGlassBorder,
      backgroundColor:
        theme.variant === 'mono'
          ? theme.colors.monoSheet
          : theme.variant === 'glass'
            ? 'transparent'
            : theme.colors.sheetGlass,
      /* Brand pane: the moon-white sheen of the main cards over the dusk glass. */
      ...(theme.sheetHighlight ? { borderTopColor: theme.sheetHighlight } : {}),
      padding: spacing.md,
      gap: spacing.sm,
      overflow: 'hidden',
      ...glassBackdropFilter(theme, theme.sheetBackdropBlur),
    },
    header: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.xs,
    },
    headerText: {
      flex: 1,
      gap: 2,
    },
    title: {
      ...typography.label,
      fontSize: 15,
      color: theme.colors.textPrimary,
    },
    subtitle: {
      ...typography.caption,
      fontSize: 11.5,
      color: theme.colors.textMuted,
    },
    closeButton: {
      width: 36,
      height: 36,
      borderRadius: radius.sm,
      alignItems: 'center',
      justifyContent: 'center',
    },
    addRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
    },
    inputShell: {
      flex: 1,
      minHeight: 44,
      justifyContent: 'center',
      paddingHorizontal: spacing.sm,
      borderRadius: radius.sm,
      borderWidth: 1,
      borderColor: theme.colors.wellEdge,
      backgroundColor: theme.colors.wellFill,
    },
    inputError: {
      borderColor: theme.colors.danger,
    },
    input: {
      paddingVertical: spacing.xs,
      color: theme.colors.textPrimary,
      fontSize: 14,
      fontWeight: '500',
    },
    /** 44×44 plus: the one filled control in the sheet, matched to the input. */
    addButton: {
      width: 44,
      height: 44,
      borderRadius: radius.sm,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor:
        theme.variant === 'mono' ? theme.colors.monoPrimary : theme.colors.skyBright,
      /* Amber halo of the primary action. */
      ...(theme.controlGlow ? { boxShadow: `0 4px 16px ${theme.controlGlow}` } : {}),
    },
    /**
     * Dark mono: the inverse fill would glare like a light spot on the OLED
     * sheet, so the plus sits on a graphite plate under a visible contour.
     */
    addButtonMono: {
      borderWidth: 1,
      borderColor: theme.colors.borderStrong,
      backgroundColor: theme.colors.surfaceAlt,
    },
    error: {
      ...typography.caption,
      fontSize: 11.5,
      fontWeight: '600',
      color: theme.colors.danger,
    },
    hint: {
      ...typography.caption,
      fontSize: 11.5,
      color: theme.colors.textMuted,
    },
    list: {
      flexShrink: 1,
    },
    listContent: {
      gap: spacing.xs,
    },
    /** One grouped card: rows are split by hairlines, not their own frames. */
    listCard: {
      overflow: 'hidden',
      borderRadius: 14,
      borderWidth: 1,
      borderColor: theme.colors.wellEdge,
      backgroundColor: theme.colors.wellFill,
    },
    separator: {
      height: StyleSheet.hairlineWidth,
      marginLeft: spacing.sm,
      backgroundColor: theme.colors.divider,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xxs,
      minHeight: 48,
      paddingLeft: spacing.sm,
      paddingRight: spacing.xxs,
    },
    rowTitle: {
      flex: 1,
      fontSize: 13.5,
      fontWeight: '500',
      color: theme.colors.textPrimary,
    },
    rowInput: {
      minWidth: 0,
    },
    /** Plain icon with a 36×36 finger target — no frames, no grey plates. */
    iconButton: {
      width: 36,
      height: 36,
      borderRadius: radius.sm,
      alignItems: 'center',
      justifyContent: 'center',
    },
    pressed: {
      opacity: 0.65,
    },
  });
