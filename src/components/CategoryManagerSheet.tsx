import { Check, Pencil, Plus, Trash2, X } from 'lucide-react-native';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useCategoryEditor } from '@/hooks/useCategoryEditor';
import type { Theme } from '@/theme';
import { glassBackdropFilter, radius, sheetFrame, spacing, typography, useResponsive } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';

import { AnimatedDialog } from './AnimatedSheet';
import { AppButton } from './AppButton';
import { AppIconButton } from './AppIconButton';
import { AppTextInput } from './AppTextInput';
import { ConfirmDialog } from './ConfirmDialog';
import { GlassBackdrop } from './GlassSurface';
import { KeyboardAwareView } from './KeyboardAwareView';
import { SheetHeader } from './SheetHeader';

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
  const isLightMinimal = theme.id === 'light-minimal';

  const {
    draft,
    error,
    editing,
    editDraft,
    editError,
    pendingDelete,
    scrollRef,
    onInputFocus,
    changeDraft,
    changeEditDraft,
    submitAdd,
    startEdit,
    submitEdit,
    cancelEdit,
    requestDelete,
    confirmDelete,
    cancelDelete,
  } = useCategoryEditor({ onAdd, onRename, onRemove });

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
            <SheetHeader
              title="Категории"
              subtitle="Справочник категорий для платежей периода"
              onClose={onClose}
              closeLabel="Готово"
            />

            <View style={styles.addRow}>
              <AppTextInput
                value={draft}
                onChangeText={changeDraft}
                onSubmitEditing={submitAdd}
                placeholder="Новая категория"
                placeholderTextColor={theme.colors.textMuted}
                maxLength={32}
                autoCorrect={false}
                returnKeyType="done"
                accessibilityLabel="Название новой категории"
                hasError={Boolean(error)}
                shape="sm"
                containerStyle={styles.inputGrow}
                style={styles.input}
              />
              <AppButton
                iconOnly
                onPress={submitAdd}
                accessibilityLabel="Добавить категорию"
                icon={(color) => (
                  <Plus
                    size={18}
                    color={
                      isLightMinimal
                        ? color
                        : isDarkMono
                          ? theme.colors.textPrimary
                          : theme.colors.textOnAccent
                    }
                    strokeWidth={3}
                  />
                )}
                legacyStyle={[styles.addButton, isDarkMono ? styles.addButtonMono : null]}
                legacyPressedOpacity={0.65}
              />
            </View>
            {error ? <Text style={styles.error}>{error}</Text> : null}

            <ScrollView
              ref={scrollRef}
              style={styles.list}
              contentContainerStyle={styles.listContent}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              showsHorizontalScrollIndicator={false}
              automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}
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
                              <AppTextInput
                                value={editDraft}
                                onChangeText={changeEditDraft}
                                onSubmitEditing={submitEdit}
                                autoFocus
                                maxLength={32}
                                autoCorrect={false}
                                returnKeyType="done"
                                accessibilityLabel={`Новое название категории ${name}`}
                                onFocus={onInputFocus}
                                hasError={Boolean(editError)}
                                shape="sm"
                                containerStyle={styles.inputGrow}
                                style={styles.input}
                              />
                              <AppIconButton
                                onPress={submitEdit}
                                hitSlop={6}
                                accessibilityLabel="Сохранить название"
                                variant="ghost"
                                shape="rounded"
                                size="sm"
                                pressedOpacity={0.65}
                                icon={
                                  <Check
                                    size={16}
                                    color={isLightMinimal ? theme.colors.textPrimary : theme.colors.accent}
                                    strokeWidth={2.6}
                                  />
                                }
                              />
                              <AppIconButton
                                onPress={cancelEdit}
                                hitSlop={6}
                                accessibilityLabel="Отменить переименование"
                                variant="ghost"
                                shape="rounded"
                                size="sm"
                                pressedOpacity={0.65}
                                icon={<X size={16} color={theme.colors.textMuted} strokeWidth={2.4} />}
                              />
                            </>
                          ) : (
                            <>
                              <Text style={styles.rowTitle} numberOfLines={1}>
                                {name}
                              </Text>
                              <AppIconButton
                                onPress={() => startEdit(name)}
                                hitSlop={6}
                                accessibilityLabel={`Переименовать категорию ${name}`}
                                variant="ghost"
                                shape="rounded"
                                size="sm"
                                pressedOpacity={0.65}
                                icon={
                                  <Pencil size={15} color={theme.colors.textSecondary} strokeWidth={2.2} />
                                }
                              />
                              <AppIconButton
                                onPress={() => requestDelete(name)}
                                hitSlop={6}
                                accessibilityLabel={`Удалить категорию ${name}`}
                                variant="ghost"
                                shape="rounded"
                                size="sm"
                                pressedOpacity={0.65}
                                icon={<Trash2 size={15} color={theme.colors.danger} strokeWidth={2.2} />}
                              />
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
        onCancel={cancelDelete}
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
      flexShrink: 1,
      minHeight: 0,
    },
    card: {
      flexShrink: 1,
      maxHeight: '100%',
      minHeight: 0,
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
    addRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
    },
    inputGrow: {
      flex: 1,
      minWidth: 0,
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
  });
