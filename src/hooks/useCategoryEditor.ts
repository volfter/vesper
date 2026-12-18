import { useState } from 'react';

import { useKeyboardScroll } from '@/hooks/useKeyboardScroll';
import { hapticSelection, hapticWarning } from '@/utils/haptics';

interface CategoryEditorHandlers {
  /** Adds a category; returns an error text on failure. */
  onAdd: (name: string) => string | null;
  /** Renames a category and its payments; returns an error text on failure. */
  onRename: (from: string, to: string) => string | null;
  onRemove: (name: string) => void;
}

/**
 * Shared state of the category editor: the add draft, the inline rename draft
 * and the delete confirmation. Both the manager sheet and the picker drive it,
 * so creating, renaming and deleting behave identically in every entry point.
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
