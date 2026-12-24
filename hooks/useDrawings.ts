// useDrawings.ts
import { useState, useEffect, useCallback } from 'react';
import { DrawingManager, Drawing } from '../services/DrawingManager';

export const useDrawings = () => {
  const [drawings, setDrawings] = useState<Drawing[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [drawingMode, setDrawingModeState] = useState<string | null>(() =>
    DrawingManager.getInstance().getDrawingMode()
  );

  useEffect(() => {
    const manager = DrawingManager.getInstance();

    const handleDrawingsChange = (currentDrawings: Drawing[]) => {
      setDrawings(currentDrawings);
      setSelectedId(manager.getSelectedDrawingId());
    };

    const handleModeChange = (mode: string | null) => {
      setDrawingModeState(mode);
    };

    manager.registerListener(handleDrawingsChange);
    manager.registerModeListener(handleModeChange);

    return () => {
      manager.unregisterListener(handleDrawingsChange);
      manager.unregisterModeListener(handleModeChange);
    };
  }, []);

  const setDrawingMode = useCallback((mode: string | null) => {
    DrawingManager.getInstance().setDrawingMode(mode);
  }, []);

  const addDrawing = useCallback((drawing: Omit<Drawing, 'id'>) => {
    return DrawingManager.getInstance().addDrawing(drawing);
  }, []);

  const removeDrawing = useCallback((id: string) => {
    DrawingManager.getInstance().removeDrawing(id);
  }, []);

  const updateDrawing = useCallback((id: string, updates: Partial<Drawing>) => {
    DrawingManager.getInstance().updateDrawing(id, updates);
  }, []);

  const selectDrawing = useCallback((id: string | null) => {
    DrawingManager.getInstance().selectDrawing(id);
  }, []);

  const toggleLock = useCallback((id: string) => {
    DrawingManager.getInstance().toggleLock(id);
  }, []);

  const toggleVisibility = useCallback((id: string) => {
    DrawingManager.getInstance().toggleVisibility(id);
  }, []);

  const duplicateDrawing = useCallback((id: string) => {
    DrawingManager.getInstance().duplicateDrawing(id);
  }, []);

  const copyDrawing = useCallback((id: string) => {
    DrawingManager.getInstance().copy(id);
  }, []);

  const pasteDrawing = useCallback(() => {
    DrawingManager.getInstance().paste();
  }, []);

  const clearAll = useCallback(() => {
    DrawingManager.getInstance().clearAll();
  }, []);

  const lockAll = useCallback(() => {
    DrawingManager.getInstance().lockAll();
  }, []);

  const unlockAll = useCallback(() => {
    DrawingManager.getInstance().unlockAll();
  }, []);

  const hideAll = useCallback(() => {
    DrawingManager.getInstance().hideAll();
  }, []);

  const showAll = useCallback(() => {
    DrawingManager.getInstance().showAll();
  }, []);

  const undo = useCallback(() => {
    DrawingManager.getInstance().undo();
  }, []);

  const redo = useCallback(() => {
    DrawingManager.getInstance().redo();
  }, []);

  const moveUp = useCallback((id: string) => {
    DrawingManager.getInstance().moveUp(id);
  }, []);

  const moveDown = useCallback((id: string) => {
    DrawingManager.getInstance().moveDown(id);
  }, []);

  return {
    drawings,
    selectedId,
    drawingMode,
    setDrawingMode,
    addDrawing,
    removeDrawing,
    updateDrawing,
    selectDrawing,
    toggleLock,
    toggleVisibility,
    duplicateDrawing,
    copyDrawing,
    pasteDrawing,
    clearAll,
    lockAll,
    unlockAll,
    hideAll,
    showAll,
    undo,
    redo,
    moveUp,
    moveDown,
  };
};
