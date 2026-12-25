import { useState } from 'react';

import { useKeyboardScroll } from '@/hooks/useKeyboardScroll';
import { hapticSelection, hapticWarning } from '@/utils/haptics';

interface CategoryEditorHandlers {
  /** Добавляет категорию; возвращает текст ошибки при неудаче. */
  onAdd: (name: string) => string | null;
  /** Переименовывает категорию и её платежи; возвращает текст ошибки при неудаче. */
  onRename: (from: string, to: string) => string | null;
  onRemove: (name: string) => void;
}

/**
 * Общее состояние редактора категорий: черновик добавления, черновик
 * переименования и подтверждение удаления. Его используют и шторка управления,
 * и выбор категории, поэтому создание, переименование и удаление ведут себя
 * одинаково во всех точках входа.
 */
export function useCategoryEditor({ onAdd, onRename, onRemove }: CategoryEditorHandlers) {
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);
  const { ref: scrollRef, onInputFocus } = useKeyboardScroll();

  const changeDraft = (text: string) => {
    setDraft(text);
    if (error) {
      setError(null);
    }
  };

  const changeEditDraft = (text: string) => {
    setEditDraft(text);
    if (editError) {
      setEditError(null);
    }
  };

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

  const cancelEdit = () => {
    hapticSelection();
    setEditing(null);
    setEditError(null);
  };

  const requestDelete = (name: string) => {
    hapticWarning();
    setPendingDelete(name);
  };

  const confirmDelete = () => {
    if (pendingDelete !== null) {
      onRemove(pendingDelete);
    }
    setPendingDelete(null);
  };

  const cancelDelete = () => setPendingDelete(null);

  return {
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
  };
}
