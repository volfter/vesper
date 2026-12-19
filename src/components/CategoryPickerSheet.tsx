import { Check, Pencil, Plus, Trash2, X } from 'lucide-react-native';
import { useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useCategoryEditor } from '@/hooks/useCategoryEditor';
import type { Theme } from '@/theme';
import { MIN_TOUCH, glassBackdropFilter, radius, sheetFrame, spacing, typography, useResponsive } from '@/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import { hapticSelection } from '@/utils/haptics';

import { AnimatedDialog } from './AnimatedSheet';
import { AppButton } from './AppButton';
import { AppIconButton } from './AppIconButton';
import { AppTextInput } from './AppTextInput';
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
  /** Management hooks; the edit-mode toggle appears only when all are given. */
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
 * Compact category chooser stacked over the payment form. Selection mode is a
 * clean two-column grid of pills; when the form passes the management hooks, a
 * pencil in the header swaps the body for a one-column editor with inline add,
 * rename and delete, all without closing the sheet.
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
  const isLightMinimal = theme.id === 'light-minimal';
  const canManage = onAdd !== undefined && onRename !== undefined && onRemove !== undefined;
  const editor = useCategoryEditor({
    onAdd: onAdd ?? noopAdd,
    onRename: onRename ?? noopRename,
    onRemove: onRemove ?? noopRemove,
  });
  const [isEditMode, setEditMode] = useState(false);
  const showEditor = canManage && isEditMode;

  const toggleEditMode = () => {
    if (isEditMode && editor.editing !== null) {
      editor.cancelEdit();
    } else {
      hapticSelection();
    }
    setEditMode((active) => !active);
  };

  const modeIconColor = isEditMode
    ? theme.variant === 'mono'
      ? theme.colors.monoTabActiveInk
      : theme.colors.accent
    : theme.colors.textSecondary;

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
            <SheetHeader
              title="Категория"
              onClose={onClose}
              actions={
                canManage ? (
                  <AppIconButton
                    onPress={toggleEditMode}
                    hitSlop={6}
                    accessibilityLabel="Управление категориями"
                    accessibilityHint={
                      isEditMode
                        ? 'Вернуться к выбору категорий'
                        : 'Открыть редактирование категорий'
                    }
                    accessibilityState={{ selected: isEditMode }}
                    active={isEditMode}
                    shape="circle"
                    size="sm"
                    icon={
                      isEditMode ? (
                        <Check size={16} color={modeIconColor} strokeWidth={2.6} />
                      ) : (
                        <Pencil size={15} color={modeIconColor} strokeWidth={2.2} />
                      )
                    }
                  />
                ) : undefined
              }
            />

            <ScrollView
              ref={canManage ? editor.scrollRef : undefined}
              style={styles.list}
              contentContainerStyle={styles.content}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              showsHorizontalScrollIndicator={false}
              automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}
            >
              {showEditor ? (
                <View style={styles.editList}>
                  <View style={styles.addBox}>
                    <View style={styles.manageRow}>
                      <AppTextInput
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
                        hasError={Boolean(editor.error)}
                        containerStyle={styles.inputGrow}
                        style={styles.input}
                      />
                      <AppButton
                        iconOnly
                        onPress={editor.submitAdd}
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
                    {editor.error ? <Text style={styles.error}>{editor.error}</Text> : null}
                  </View>

                  {categories.map((name) => {
                    if (editor.editing === name) {
                      return (
                        <View key={name} style={styles.editItem}>
                          <View style={styles.editInputRow}>
                            <AppTextInput
                              value={editor.editDraft}
                              onChangeText={editor.changeEditDraft}
                              onSubmitEditing={editor.submitEdit}
                              autoFocus
                              maxLength={32}
                              autoCorrect={false}
                              returnKeyType="done"
                              accessibilityLabel={`Новое название категории ${name}`}
                              onFocus={editor.onInputFocus}
                              hasError={Boolean(editor.editError)}
                              containerStyle={styles.inputGrow}
                              style={styles.input}
                            />
                            <AppIconButton
                              onPress={editor.submitEdit}
                              hitSlop={6}
                              accessibilityLabel="Сохранить название"
                              variant="ghost"
                              shape="rounded"
                              size="sm"
                              icon={
                                <Check
                                  size={16}
                                  color={isLightMinimal ? theme.colors.textPrimary : theme.colors.accent}
                                  strokeWidth={2.6}
                                />
                              }
                            />
                            <AppIconButton
                              onPress={editor.cancelEdit}
                              hitSlop={6}
                              accessibilityLabel="Отменить переименование"
                              variant="ghost"
                              shape="rounded"
                              size="sm"
                              icon={<X size={16} color={theme.colors.textMuted} strokeWidth={2.4} />}
                            />
                          </View>
                          {editor.editError ? (
                            <Text style={styles.error}>{editor.editError}</Text>
                          ) : null}
                        </View>
                      );
                    }
                    return (
                      <View key={name} style={styles.editRow}>
                        <Pressable
                          onPress={() => editor.startEdit(name)}
                          accessibilityRole="button"
                          accessibilityLabel={`Переименовать категорию ${name}`}
                          style={({ pressed }) => [styles.editRowMain, pressed && styles.pressed]}
                        >
                          <Text style={styles.editRowTitle} numberOfLines={1}>
                            {name}
                          </Text>
                          <Pencil size={15} color={theme.colors.textSecondary} strokeWidth={2.2} />
                        </Pressable>
                        <AppIconButton
                          onPress={() => editor.requestDelete(name)}
                          accessibilityLabel={`Удалить категорию ${name}`}
                          variant="ghost"
                          shape="rounded"
                          size="md"
                          style={styles.deleteButton}
                          icon={<Trash2 size={15} color={theme.colors.danger} strokeWidth={2.2} />}
                        />
                      </View>
                    );
                  })}
                </View>
              ) : (
                <View style={styles.grid}>
                  {options.map((option) => {
                    const isActive = option.value === value;
                    return (
                      <Pressable
                        key={option.value ?? '__none__'}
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
                          pressed && styles.pressed,
                        ]}
                      >
                        <Text
                          style={[styles.optionLabel, isActive && styles.optionLabelActive]}
                          numberOfLines={2}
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
                    );
                  })}
                </View>
              )}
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
    /** One stable frame for both modes: the top edge stays put on toggle. */
    keyboard: {
      minHeight: '54%',
      maxHeight: '78%',
      flexShrink: 1,
    },
    card: {
      flexGrow: 1,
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
      flexGrow: 1,
      flexShrink: 1,
      minHeight: 0,
    },
    content: {
      gap: spacing.sm,
    },
    /** Two columns of clean pills: every category is one tap away. */
    grid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'space-between',
      gap: spacing.xs,
    },
    option: {
      width: '48%',
      minHeight: 48,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.xxs,
      paddingHorizontal: spacing.sm,
      paddingVertical: spacing.xs,
      borderRadius: theme.controlRadius,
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
    optionLabel: {
      flex: 1,
      minWidth: 0,
      fontSize: 13,
      fontWeight: '600',
      color: theme.colors.chipText,
    },
    optionLabelActive: {
      color: theme.variant === 'mono' ? theme.colors.monoTabActiveInk : theme.colors.chipActiveText,
    },
    /** One-column editor: inline add row on top, then rename/delete rows. */
    editList: {
      gap: spacing.xs,
    },
    addBox: {
      gap: spacing.xs,
    },
    manageRow: {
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
      width: MIN_TOUCH,
      height: MIN_TOUCH,
      borderRadius: theme.controlRadius,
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
    editRow: {
      minHeight: 48,
      flexDirection: 'row',
      alignItems: 'stretch',
      borderRadius: theme.controlRadius,
      borderWidth: 1,
      borderColor: theme.colors.wellEdge,
      backgroundColor: theme.colors.wellFill,
      overflow: 'hidden',
    },
    /** Label + inline pencil: the whole area renames, nothing else does. */
    editRowMain: {
      flex: 1,
      minWidth: 0,
      minHeight: 48,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.xs,
      paddingLeft: spacing.sm,
      paddingRight: spacing.xs,
    },
    editRowTitle: {
      flex: 1,
      minWidth: 0,
      fontSize: 13.5,
      fontWeight: '500',
      color: theme.colors.textPrimary,
    },
    /** Delete stays strictly under the far-right trash icon. */
    deleteButton: {
      width: MIN_TOUCH,
      height: 48,
    },
    editItem: {
      gap: spacing.xxs,
    },
    editInputRow: {
      minHeight: MIN_TOUCH,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
    },
    pressed: {
      opacity: 0.7,
    },
  });
