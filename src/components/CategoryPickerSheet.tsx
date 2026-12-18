import { Check, Pencil, Plus, Trash2, X } from 'lucide-react-native';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { useCategoryEditor } from '@/hooks/useCategoryEditor';
import type { Theme } from '@/theme';
import { glassBackdropFilter, radius, sheetFrame, spacing, typography, useResponsive } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import { hapticSelection } from '@/utils/haptics';

import { AnimatedDialog } from './AnimatedSheet';
import { ConfirmDialog } from './ConfirmDialog';
import { GlassBackdrop } from './GlassSurface';
import { KeyboardAwareView } from './KeyboardAwareView';
import { SheetHeader } from './SheetHeader';

interface CategoryPickerSheetProps {
  /** Categories offered in the grid, presets plus already used ones. */
  categories: readonly string[];
  /** Selected category; `null` means "Без категории". */
  value: string | null;
  onSelect: (value: string | null) => void;
  onClose: () => void;
  /** Management hooks; inline create/rename/delete appear only when all are given. */
  onAdd?: (name: string) => string | null;
  onRename?: (from: string, to: string) => string | null;
  onRemove?: (name: string) => void;
}

/** One option of the grid: the empty category first, then the named ones. */
interface CategoryOption {
  value: string | null;
  label: string;
}

const noopAdd = () => null;
const noopRename = () => null;
const noopRemove = () => undefined;

/**
 * Compact category chooser stacked over the payment form. A two-column grid
 * replaces the old horizontally scrolling chip strip: every category is one
 * tap away and the list never hides its tail off-screen. When the form passes
 * the management hooks, adding, renaming and deleting happen inline without
 * closing the sheet.
 */
export function CategoryPickerSheet({
  categories,
  value,
  onSelect,
  onClose,
  onAdd,
  onRename,
  onRemove,
}: CategoryPickerSheetProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const responsive = useResponsive();
  /** BWR and dark-mono: the inverse plus plate would glare on the void. */
  const isDarkMono = theme.variant === 'mono' && theme.isDark;
  const canManage = onAdd !== undefined && onRename !== undefined && onRemove !== undefined;
  const editor = useCategoryEditor({
    onAdd: onAdd ?? noopAdd,
    onRename: onRename ?? noopRename,
    onRemove: onRemove ?? noopRemove,
  });

  const options: readonly CategoryOption[] = [
    { value: null, label: 'Без категории' },
    ...categories.map((name) => ({ value: name, label: name })),
  ];

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={[styles.overlay, { padding: responsive.gutter }]}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Закрыть выбор категории"
        />
        <KeyboardAwareView style={[sheetFrame(responsive, 400), styles.keyboard]}>
          <AnimatedDialog style={styles.card} accessibilityViewIsModal>
            <GlassBackdrop tone="sheet" radius={theme.cardRadius} corners="all" />
            <SheetHeader title="Категория" onClose={onClose} />

            <ScrollView
              ref={canManage ? editor.scrollRef : undefined}
              style={styles.list}
              contentContainerStyle={styles.content}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              showsHorizontalScrollIndicator={false}
              automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}
            >
              {canManage ? (
                <View style={styles.manageBox}>
                  {editor.editing !== null ? (
                    <>
                      <View style={styles.manageRow}>
                        <View
                          style={[
                            styles.inputShell,
                            editor.editError ? styles.inputError : null,
                          ]}
                        >
                          <TextInput
                            value={editor.editDraft}
                            onChangeText={editor.changeEditDraft}
                            onSubmitEditing={editor.submitEdit}
                            autoFocus
                            maxLength={32}
                            autoCorrect={false}
                            returnKeyType="done"
                            accessibilityLabel={`Новое название категории ${editor.editing}`}
                            onFocus={editor.onInputFocus}
                            style={styles.input}
                          />
                        </View>
                        <Pressable
                          onPress={editor.submitEdit}
                          hitSlop={6}
                          accessibilityRole="button"
                          accessibilityLabel="Сохранить название"
                          style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
                        >
                          <Check size={16} color={theme.colors.accent} strokeWidth={2.6} />
                        </Pressable>
                        <Pressable
                          onPress={editor.cancelEdit}
                          hitSlop={6}
                          accessibilityRole="button"
                          accessibilityLabel="Отменить переименование"
                          style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
                        >
                          <X size={16} color={theme.colors.textMuted} strokeWidth={2.4} />
                        </Pressable>
                      </View>
                      {editor.editError ? (
                        <Text style={styles.error}>{editor.editError}</Text>
                      ) : null}
                    </>
                  ) : (
                    <>
                      <View style={styles.manageRow}>
                        <View style={[styles.inputShell, editor.error ? styles.inputError : null]}>
                          <TextInput
                            value={editor.draft}
                            onChangeText={editor.changeDraft}
                            onSubmitEditing={editor.submitAdd}
                            placeholder="Новая категория"
                            placeholderTextColor={theme.colors.textMuted}
                            maxLength={32}
                            autoCorrect={false}
                            returnKeyType="done"
                            accessibilityLabel="Название новой категории"
                            onFocus={editor.onInputFocus}
                            style={styles.input}
                          />
                        </View>
                        <Pressable
                          onPress={editor.submitAdd}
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
                      {editor.error ? <Text style={styles.error}>{editor.error}</Text> : null}
                    </>
                  )}
                </View>
              ) : null}

              <View style={styles.grid}>
                {options.map((option) => {
                  const isActive = option.value === value;
                  const categoryName = option.value;
                  const editable = canManage && categoryName !== null;
                  return (
                    <View key={option.value ?? '__none__'} style={styles.cell}>
                      <Pressable
                        onPress={() => {
                          hapticSelection();
                          onSelect(option.value);
                        }}
                        accessibilityRole="button"
                        accessibilityState={{ selected: isActive }}
                        accessibilityLabel={option.label}
                        style={({ pressed }) => [
                          styles.option,
                          isActive && styles.optionActive,
                          editable && editor.editing === categoryName && styles.optionEditing,
                          pressed && styles.pressed,
                        ]}
                      >
                        <Text
                          style={[styles.optionLabel, isActive && styles.optionLabelActive]}
                          numberOfLines={1}
                        >
                          {option.label}
                        </Text>
                        {isActive ? (
                          <Check
                            size={14}
                            color={
                              theme.variant === 'mono'
                                ? theme.colors.monoTabActiveInk
                                : theme.colors.chipActiveText
                            }
                            strokeWidth={3}
                          />
                        ) : null}
                      </Pressable>
                      {editable && categoryName !== null ? (
                        <View style={styles.cellActions}>
                          <Pressable
                            onPress={() => editor.startEdit(categoryName)}
                            hitSlop={4}
                            accessibilityRole="button"
                            accessibilityLabel={`Переименовать категорию ${categoryName}`}
                            style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
                          >
                            <Pencil size={15} color={theme.colors.textSecondary} strokeWidth={2.2} />
                          </Pressable>
                          <Pressable
                            onPress={() => editor.requestDelete(categoryName)}
                            hitSlop={4}
                            accessibilityRole="button"
                            accessibilityLabel={`Удалить категорию ${categoryName}`}
                            style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
                          >
                            <Trash2 size={15} color={theme.colors.danger} strokeWidth={2.2} />
                          </Pressable>
                        </View>
                      ) : null}
                    </View>
                  );
                })}
              </View>
            </ScrollView>
          </AnimatedDialog>
        </KeyboardAwareView>
      </View>

      {canManage ? (
        <ConfirmDialog
          visible={editor.pendingDelete !== null}
          title="Удалить категорию?"
          message={
            editor.pendingDelete === null
              ? undefined
              : `«${editor.pendingDelete}» исчезнет из вкладок, а её платежи вернутся в «Без категории».`
          }
          confirmLabel="Удалить"
          cancelLabel="Оставить"
          onConfirm={editor.confirmDelete}
          onCancel={editor.cancelDelete}
        />
      ) : null}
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
      gap: spacing.sm,
      padding: spacing.md,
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
            : theme.colors.glassBorder,
      backgroundColor:
        theme.variant === 'mono'
          ? theme.colors.monoSheet
          : theme.variant === 'glass'
            ? 'transparent'
            : theme.colors.sheetSurface,
      overflow: 'hidden',
      ...glassBackdropFilter(theme, theme.sheetBackdropBlur),
      ...theme.shadows.card,
    },
    list: {
      flexShrink: 1,
      minHeight: 0,
    },
    content: {
      gap: spacing.sm,
    },
    manageBox: {
      gap: spacing.xs,
    },
    manageRow: {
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
    /** Two columns: every category is one tap away, no sideways scrolling. */
    grid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'space-between',
      gap: spacing.xs,
    },
    cell: {
      width: '48.5%',
    },
    option: {
      width: '100%',
      minHeight: 48,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 6,
      paddingHorizontal: spacing.sm,
      borderRadius: radius.sm,
      borderWidth: 1,
      borderColor: theme.colors.chipBorder,
      backgroundColor: theme.colors.chipSurface,
    },
    optionActive: {
      /* Monochrome themes invert the chip instead of tinting it. */
      borderColor:
        theme.variant === 'mono' ? theme.colors.monoTabActive : theme.colors.chipActiveBorder,
      backgroundColor:
        theme.variant === 'mono' ? theme.colors.monoTabActive : theme.colors.chipActiveSurface,
    },
    optionEditing: {
      borderColor:
        theme.variant === 'mono' ? theme.colors.monoTabActive : theme.colors.accentBorder,
    },
    optionLabel: {
      flexShrink: 1,
      fontSize: 13,
      fontWeight: '600',
      color: theme.colors.chipText,
    },
    optionLabelActive: {
      color: theme.variant === 'mono' ? theme.colors.monoTabActiveInk : theme.colors.chipActiveText,
    },
    cellActions: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'flex-end',
      gap: spacing.xxs,
      paddingTop: spacing.xxs,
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
      opacity: 0.7,
    },
  });
