// TradingChart.tsx
import React, { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import { init, dispose, Chart, registerOverlay } from 'klinecharts';
import { registerCustomOverlays } from '../overlays';
import { DERIV_WS_URL, TIMEFRAME_GRANULARITY } from '../constants';
import { NEW_APP_ID } from '../src/services/derivApiService';
import { Timeframe } from '../types';
import { 
  AlertCircle, Eye, EyeOff, RefreshCw, ChevronDown, Bell, Star, 
  Sparkles, FileText, History, Trash2, X, Sliders, Play, Plus, Map, Settings 
} from 'lucide-react';
import { format } from 'date-fns';

// Import newly created modular components
import ChartToolbar from './ChartToolbar';
import DrawingToolbar from './DrawingToolbar';
import StatusBar from './StatusBar';
import IndicatorLibrary, { DEFAULT_PARAMS_MAP } from './IndicatorLibrary';
import DrawingProperties from './DrawingProperties';
import ChartSettings from './ChartSettings';
import OverlayManager from './OverlayManager';
import IndicatorLayer from './IndicatorLayer';
import DrawingLayer from './DrawingLayer';
import { AISignalPanel } from './AISignalPanel';

// Import services and hooks
import { DrawingManager } from '../services/DrawingManager';
import { IndicatorManager } from '../services/IndicatorManager';
import { OverlayManager as OverlayService } from '../services/OverlayManager';
import { ChartUIService } from '../services/ChartUIService';
import { TemplateManager, ChartTemplate } from '../services/TemplateManager';
import { useToolbar } from '../hooks/useToolbar';
import { useDrawings } from '../hooks/useDrawings';
import { useIndicators } from '../hooks/useIndicators';
import { useDeriv } from '../hooks/useDeriv';
import { useChart } from '../hooks/useChart';
import { ChartStateMachine, ChartState } from '../services/ChartStateMachine';

interface TradingChartProps {
  underlying_symbol?: string;
  timeframe: Timeframe;
  onTimeframeChange: (timeframe: Timeframe) => void;
  barrier?: string | number;
  onBarrierChange?: (barrier: string) => void;
  barrierEditable?: boolean;
  openPositions?: any[];
  onMarketSelectorOpen?: () => void;
  onSymbolSelect?: (symbol: string) => void;
  onIndicatorsClick?: () => void;
  onDrawingsClick?: () => void;
  onSettingsClick?: () => void;
  onAIClick?: () => void;
}

let overlaysRegistered = false;

const TradingChart: React.FC<TradingChartProps> = ({
  underlying_symbol = '1HZ100V',
  timeframe,
  onTimeframeChange,
  barrier,
  onBarrierChange,
  barrierEditable = false,
  openPositions = [],
  onMarketSelectorOpen,
  onSymbolSelect,
  onIndicatorsClick,
  onDrawingsClick,
  onSettingsClick,
  onAIClick,
}) => {
  const chartContainerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<Chart | null>(null);
  const isDrawingBrushRef = useRef(false);
  const brushPointsRef = useRef<{ timestamp: number; value: number }[]>([]);
  const tempBrushOverlayIdRef = useRef<string | null>(null);
  const isDraggingBarrierRef = useRef(false);
  const currentBarrierLevelRef = useRef<number | null>(null);
  const barrierRef = useRef(barrier);
  barrierRef.current = barrier;
  const onBarrierChangeRef = useRef(onBarrierChange);
  onBarrierChangeRef.current = onBarrierChange;
  const barrierEditableRef = useRef(barrierEditable);
  barrierEditableRef.current = barrierEditable;
  
  const {
    state: chartState,
    candles,
    latestCandle: hookLatestCandle,
    lastPrice: hookLastPrice,
    errorMessage: hookErrorMessage,
    forceReload
  } = useChart(underlying_symbol, timeframe);

  const isLoading = chartState === ChartState.CONNECTING || chartState === ChartState.LOADING_HISTORY;
  const chartError = chartState === ChartState.ERROR ? hookErrorMessage : null;

  const [lastPrice, setLastPrice] = useState<number>(0);
  const [latestCandle, setLatestCandle] = useState<any>(null);

  // Layout states
  const [isSidebarOpen, setSidebarOpen] = useState(false);
  const [activeSidebarTab, setActiveSidebarTab] = useState<'indicators' | 'drawings' | 'settings' | 'alerts' | 'templates' | 'ai'>('indicators');
  
  const [isBottomOpen, setBottomOpen] = useState(true);
  const [bottomTab, setBottomTab] = useState<'positions' | 'history'>('positions');
  const [bottomHeight, setBottomHeight] = useState(140);
  const [isDraggingBottom, setIsDraggingBottom] = useState(false);

  // States for StatusBar
  const [crosshairData, setCrosshairData] = useState<any>(null);
  const [isIndicatorLegendExpanded, setIsIndicatorLegendExpanded] = useState(false);
  const [editingIndicatorId, setEditingIndicatorId] = useState<string | null>(null);
  const [editingIndicatorParams, setEditingIndicatorParams] = useState<{ label: string; value: number }[]>([]);
  const [hoveredDataIndex, setHoveredDataIndex] = useState<number | null>(null);

  // Template Manager integration
  const [chartTemplates, setChartTemplates] = useState<ChartTemplate[]>([]);
  const [newTemplateName, setNewTemplateName] = useState('');
  const [templateNotice, setTemplateNotice] = useState<string | null>(null);
  const [pendingTextOverlay, setPendingTextOverlay] = useState<any | null>(null);
  const [textNoteInput, setTextNoteInput] = useState('Text Note');

  // Hooks & Services
  const {
    drawingMode,
    setDrawingMode,
    drawings,
    clearAll: clearAllDrawings,
    toggleLock,
    toggleVisibility: toggleDrawingVisibility,
    removeDrawing,
    undo,
    redo
  } = useDrawings();

  const {
    activeIndicators,
    clearAll: clearAllIndicators,
    toggleVisibility: toggleIndicatorVisibility,
    removeIndicator: removeIndicatorFromChart,
    setParams: setIndicatorParams
  } = useIndicators();

  useEffect(() => {
    const handleTemplatesChange = (tpls: ChartTemplate[]) => {
      setChartTemplates(tpls);
    };
    TemplateManager.getInstance().registerListener(handleTemplatesChange);
    return () => {
      TemplateManager.getInstance().unregisterListener(handleTemplatesChange);
    };
  }, []);

  const handleApplyTemplate = (tpl: ChartTemplate) => {
    clearAllIndicators();
    // Use setTimeout to allow previous indicators to clear cleanly
    setTimeout(() => {
      tpl.indicators.forEach((ind: string) => {
        try {
          IndicatorManager.getInstance().addIndicator(ind);
        } catch (e) {
          console.error(`Failed to add template indicator ${ind}:`, e);
        }
      });
    }, 50);
  };

  const handleSaveCurrentTemplate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTemplateName.trim()) return;
    const activeTypes = activeIndicators.map(i => i.type);
    if (activeTypes.length === 0) {
      setTemplateNotice('Add at least one indicator on the chart first.');
      setTimeout(() => setTemplateNotice(null), 3500);
      return;
    }
    TemplateManager.getInstance().saveTemplate(newTemplateName.trim(), activeTypes, 'candle_solid', {});
    setNewTemplateName('');
    setTemplateNotice('Template saved.');
    setTimeout(() => setTemplateNotice(null), 2500);
  };

  const handleDeleteTemplate = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    TemplateManager.getInstance().deleteTemplate(id);
  };

  const {
    scaleType,
    showGrid,
    setScaleType,
    toggleGrid,
    fitContent,
    isFullscreen,
    takeScreenshot
  } = useToolbar();

  const { isConnected, sellContract, history = [], isHistoryLoading, getHistory } = useDeriv();

  // Refs for tracking data and layout
  const pingIntervalRef = useRef<any>(null);
  const barrierOverlayRef = useRef<string | null>(null);
  const positionOverlaysRef = useRef<Record<string, string>>({});
  const lastPriceRef = useRef<number>(lastPrice);
  lastPriceRef.current = lastPrice;
  const candlesRef = useRef<any[]>(candles);
  candlesRef.current = candles;
  const openPositionsRef = useRef(openPositions);
  openPositionsRef.current = openPositions;
  const loadedStreamKeyRef = useRef<string>('');
  const manualResetPendingRef = useRef<boolean>(false);
  const isUserPannedRef = useRef<boolean>(false);
  const isProgrammaticScrollRef = useRef<boolean>(false);

  const handleManualRefresh = useCallback(() => {
    manualResetPendingRef.current = true;
    isUserPannedRef.current = false;
    const chart = chartRef.current;
    if (chart) {
      isProgrammaticScrollRef.current = true;
      try {
        const targetOffset = openPositionsRef.current.length > 0 ? 150 : 60;
        chart.setOffsetRightDistance(targetOffset);
        chart.scrollToRealTime(0);
      } finally {
        isProgrammaticScrollRef.current = false;
      }
    }
    forceReload();
  }, [forceReload]);

  // Initialize Chart
  useEffect(() => {
    if (!chartContainerRef.current) return;

    if (!overlaysRegistered) {
      try {
        registerCustomOverlays();
        overlaysRegistered = true;
      } catch (e) {
        console.error('Failed to register custom overlays:', e);
      }
    }

    try {
      const chart = init(chartContainerRef.current, {
        styles: {
          grid: {
            show: showGrid,
            horizontal: {
              show: true,
              size: 1,
              color: 'rgba(255, 255, 255, 0.05)',
              style: 'dashed' as any,
              dashedValue: [2, 2]
            },
            vertical: {
              show: true,
              size: 1,
              color: 'rgba(255, 255, 255, 0.05)',
              style: 'dashed' as any,
              dashedValue: [2, 2]
            }
          },
          candle: {
            type: (timeframe.endsWith('t') ? 'area' : 'candle_solid') as any,
            tooltip: {
              showRule: 'none' as any
            },
            bar: {
              upColor: '#22c55e',
              downColor: '#ef4444',
              noChangeColor: '#888888'
            },
            area: {
              lineSize: 2,
              lineColor: '#ef4444',
              backgroundColor: [{
                offset: 0,
                color: 'rgba(239, 68, 68, 0.2)'
              }, {
                offset: 1,
                color: 'rgba(239, 68, 68, 0)'
              }]
            }
          },
          indicator: {
            tooltip: {
              showRule: 'none' as any
            },
            lastValueMark: {
              show: true
            }
          },
          overlay: {
            point: {
              color: '#ef4444',
              borderColor: 'rgba(239, 68, 68, 0.25)',
              activeColor: '#ef4444',
              activeBorderColor: 'rgba(239, 68, 68, 0.5)',
              radius: 4,
              activeRadius: 5
            },
            line: {
              style: 'solid' as any,
              size: 1,
              color: 'rgba(255, 255, 255, 0.35)',
            },
            polygon: {
              style: 'fill' as any,
              color: 'rgba(239, 68, 68, 0.15)',
            },
            text: {
              color: 'rgba(255, 255, 255, 0.45)',
              size: 10,
              family: 'monospace'
            }
          },
          xAxis: {
            axisLine: { color: 'rgba(255, 255, 255, 0.08)' },
            tickText: { color: '#8f9cae', size: 10 }
          },
          yAxis: {
            axisLine: { color: 'rgba(255, 255, 255, 0.08)' },
            tickText: { color: '#8f9cae', size: 10 }
          }
        }
      });

      if (!chart) {
        throw new Error('KLineChart initialization returned null');
      }

      chartRef.current = chart;

      // Register chart instance to services for global interactive capabilities
      DrawingManager.getInstance().setChart(chart);
      IndicatorManager.getInstance().setChart(chart);
      OverlayService.getInstance().setChart(chart);
      ChartUIService.getInstance().setChart(chart);

      let rafId: number | null = null;
      const handleResize = () => {
        if (rafId !== null) cancelAnimationFrame(rafId);
        rafId = requestAnimationFrame(() => {
          chart.resize();
          rafId = null;
        });
      };

      window.addEventListener('resize', handleResize);
      window.addEventListener('orientationchange', handleResize);

      let resizeObserver: ResizeObserver | null = null;
      if (typeof ResizeObserver !== 'undefined' && chartContainerRef.current) {
        resizeObserver = new ResizeObserver(() => {
          handleResize();
        });
        resizeObserver.observe(chartContainerRef.current);
      }

      // Track manual horizontal pan/drag so live updates never snap back
      // @ts-ignore
      chart.subscribeAction('onScroll', () => {
        if (!isProgrammaticScrollRef.current) {
          isUserPannedRef.current = true;
        }
      });

      // Subscribe to Crosshair updates
      // @ts-ignore
      chart.subscribeAction('onCrosshairChange', (event: any) => {
        if (event && event.data) {
          setCrosshairData(event.data);
          
          let idx = event.dataIndex !== undefined ? event.dataIndex : event.data.dataIndex;
          if (idx !== undefined && idx !== null) {
            setHoveredDataIndex(idx);
          } else {
            // Try to match index by timestamp
            const targetTime = event.data.time || (event.data.kLineData?.timestamp);
            if (targetTime && chartRef.current) {
              const dataList = chartRef.current.getDataList();
              const foundIdx = dataList.findIndex((d: any) => d.timestamp === targetTime);
              if (foundIdx !== -1) {
                setHoveredDataIndex(foundIdx);
                return;
              }
            }
            setHoveredDataIndex(null);
          }
        } else {
          setCrosshairData(null);
          setHoveredDataIndex(null);
        }
      });

      return () => {
        if (rafId !== null) cancelAnimationFrame(rafId);
        window.removeEventListener('resize', handleResize);
        window.removeEventListener('orientationchange', handleResize);
        if (resizeObserver) {
          resizeObserver.disconnect();
        }
        if (chartContainerRef.current) {
          DrawingManager.getInstance().clearChart(chartRef.current);
          dispose(chartContainerRef.current);
          chartRef.current = null;
        }
      };
    } catch (e) {
      console.error('KLineChart Init Error:', e);
      ChartStateMachine.getInstance().transition(ChartState.ERROR, 'Failed to initialize chart engine');
    }
  }, []);

  // Handle Timeframe Type Change (Candle vs Area)
  useEffect(() => {
    if (!chartRef.current) return;
    const isTick = timeframe.endsWith('t');
    chartRef.current.setStyles({
      candle: {
        type: (isTick ? 'area' : 'candle_solid') as any,
        tooltip: {
          showRule: 'none' as any
        }
      }
    });
  }, [timeframe]);

  // Synchronize master hook state with component state
  useEffect(() => {
    if (hookLastPrice !== undefined && hookLastPrice !== null) {
      setLastPrice(hookLastPrice);
    }
  }, [hookLastPrice]);

  useEffect(() => {
    if (hookLatestCandle) {
      setLatestCandle(hookLatestCandle);
    }
  }, [hookLatestCandle]);

  // Synchronize candles into the visual KLineChart instance without resetting user scroll
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;

    const streamKey = `${underlying_symbol}__${timeframe}`;

    if (candles.length === 0) {
      loadedStreamKeyRef.current = '';
      chart.clearData();
      return;
    }

    const existingList = chart.getDataList() || [];
    const isStreamChanged = loadedStreamKeyRef.current !== streamKey;
    const isManualResetReady = manualResetPendingRef.current && !isLoading;

    if (isStreamChanged && isLoading && existingList.length > 0) {
      return;
    }

    const needsFullApply =
      isStreamChanged ||
      isManualResetReady ||
      existingList.length === 0 ||
      candles.length < existingList.length - 1 ||
      Number(candles[candles.length - 1].timestamp) < Number(existingList[existingList.length - 1].timestamp);

    if (needsFullApply) {
      if (isStreamChanged || isManualResetReady) {
        isUserPannedRef.current = false;
      }
      if (isManualResetReady) {
        manualResetPendingRef.current = false;
      }
      const targetOffset = openPositionsRef.current.length > 0 ? 150 : 60;
      isProgrammaticScrollRef.current = true;
      try {
        chart.setOffsetRightDistance(targetOffset);
        chart.applyNewData(candles);
      } finally {
        isProgrammaticScrollRef.current = false;
      }
      if (!isLoading) {
        loadedStreamKeyRef.current = streamKey;
      }
      setTimeout(() => chartRef.current?.resize(), 50);
      return;
    }

    const chartLastTs = Number(existingList[existingList.length - 1].timestamp);
    let updateStartIdx = -1;
    for (let i = candles.length - 1; i >= 0; i--) {
      const ts = Number(candles[i].timestamp);
      if (ts === chartLastTs) {
        updateStartIdx = i;
        break;
      }
      if (ts < chartLastTs) {
        updateStartIdx = i + 1;
        break;
      }
    }
    if (updateStartIdx === -1) {
      updateStartIdx = 0;
    }
    if (updateStartIdx >= candles.length) {
      return;
    }

    const tailCandles = candles.slice(updateStartIdx);
    const willAppendNewBar = Number(tailCandles[tailCandles.length - 1].timestamp) > chartLastTs;

    let anchorIdxBefore = -1;
    let anchorTs = 0;
    let pxBefore: number | null = null;
    if (isUserPannedRef.current && willAppendNewBar && existingList.length > 0) {
      anchorIdxBefore = existingList.length - 1;
      anchorTs = Number(existingList[anchorIdxBefore].timestamp);
      const pts = chart.convertToPixel([{ dataIndex: anchorIdxBefore }], { paneId: 'candle_pane' }) as any;
      const x = Array.isArray(pts) ? pts[0]?.x : pts?.x;
      if (typeof x === 'number' && Number.isFinite(x)) {
        pxBefore = x;
      }
    }

    for (const bar of tailCandles) {
      chart.updateData(bar);
    }

    if (isUserPannedRef.current && willAppendNewBar && pxBefore !== null && anchorIdxBefore >= 0) {
      const updatedList = chart.getDataList() || [];
      let anchorIdxAfter = anchorIdxBefore;
      if (!updatedList[anchorIdxAfter] || Number(updatedList[anchorIdxAfter].timestamp) !== anchorTs) {
        anchorIdxAfter = updatedList.findIndex((d: any) => Number(d.timestamp) === anchorTs);
      }
      if (anchorIdxAfter >= 0) {
        const ptsAfter = chart.convertToPixel([{ dataIndex: anchorIdxAfter }], { paneId: 'candle_pane' }) as any;
        const pxAfter = Array.isArray(ptsAfter) ? ptsAfter[0]?.x : ptsAfter?.x;
        if (typeof pxAfter === 'number' && Number.isFinite(pxAfter)) {
          const deltaX = pxBefore - pxAfter;
          if (Math.abs(deltaX) > 0.5) {
            isProgrammaticScrollRef.current = true;
            try {
              chart.scrollByDistance(deltaX, 0);
            } finally {
              isProgrammaticScrollRef.current = false;
            }
          }
        }
      }
    }
  }, [candles, underlying_symbol, timeframe, isLoading]);

  const activePendingOverlayIdRef = useRef<string | null>(null);
  const previewOverlayIdRef = useRef<string | null>(null);
  const lastTouchEndTimeRef = useRef<number>(0);
  const setDrawingModeRef = useRef(setDrawingMode);
  const undoRef = useRef(undo);
  const redoRef = useRef(redo);

  useEffect(() => {
    setDrawingModeRef.current = setDrawingMode;
    undoRef.current = undo;
    redoRef.current = redo;
  }, [setDrawingMode, undo, redo]);

  // Handle Escape, Ctrl+Z (Undo), and Ctrl+Y / Cmd+Shift+Z (Redo) drawing shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
      if (isTyping) return;

      if (e.key === 'Escape' && drawingMode && drawingMode !== 'cursor') {
        setDrawingModeRef.current(null);
        return;
      }

      if (e.ctrlKey || e.metaKey) {
        const key = e.key.toLowerCase();
        if (key === 'z' && !e.shiftKey) {
          e.preventDefault();
          undoRef.current();
        } else if (key === 'y' || (key === 'z' && e.shiftKey)) {
          e.preventDefault();
          redoRef.current();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [drawingMode]);

  // Handle Dynamic Overlays + Press-Drag-Release & Click-Move-Click Drawing Tools
  useEffect(() => {
    const chart = chartRef.current;
    const container = chartContainerRef.current;
    if (!chart || !container) return;

    const isActiveTool = Boolean(drawingMode && drawingMode !== 'cursor');
    const isFreehandOrEraser = drawingMode === 'brush' || drawingMode === 'highlighter' || drawingMode === 'eraser';

    // Lock chart scroll & set touch-action/cursor while a drawing tool is active, restore on release
    if (isActiveTool) {
      chart.setScrollEnabled(false);
      container.style.cursor = drawingMode === 'eraser' ? 'cell' : 'crosshair';
      container.style.touchAction = 'none';
    } else {
      chart.setScrollEnabled(true);
      container.style.cursor = '';
      container.style.touchAction = '';
    }

    const overlayMap: Record<string, string> = {
      'trendline': 'segment',
      'horizontal': 'horizontalStraightLine',
      'vertical': 'verticalStraightLine',
      'ray': 'rayLine',
      'arrow': 'arrow',
      'rectangle': 'rectangle',
      'circle': 'circle',
      'triangle': 'triangle',
      'fib': 'fibonacci',
      'text': 'text',
      'priceChannel': 'priceChannelLine',
      'parallelLine': 'parallelStraightLine',
      'arc': 'arc'
    };

    if (!isActiveTool || isFreehandOrEraser) {
      return () => {
        if (chartRef.current) {
          chartRef.current.setScrollEnabled(true);
        }
        container.style.cursor = '';
        container.style.touchAction = '';
      };
    }

    const klineOverlay = overlayMap[drawingMode!];
    if (!klineOverlay) {
      return () => {
        if (chartRef.current) chartRef.current.setScrollEnabled(true);
        container.style.cursor = '';
        container.style.touchAction = '';
      };
    }

    const oneStepTools = new Set(['horizontal', 'vertical', 'text']);
    const threeStepTools = new Set(['triangle', 'priceChannel', 'parallelLine']);
    let completedByCurrentSession = false;

    const convertPixelToPoint = (clientX: number, clientY: number) => {
      const rect = container.getBoundingClientRect();
      const x = Math.max(0, Math.min(rect.width, clientX - rect.left));
      const y = Math.max(0, Math.min(rect.height, clientY - rect.top));
      const coord = (chart as any).convertFromPixel({ x, y }, { paneId: 'candle_pane' }) as any;
      if (
        coord &&
        typeof coord.value === 'number' &&
        Number.isFinite(coord.value) &&
        (coord.timestamp !== undefined || coord.dataIndex !== undefined)
      ) {
        return {
          timestamp: coord.timestamp,
          dataIndex: coord.dataIndex,
          value: coord.value,
        };
      }
      return null;
    };

    const buildDragPoints = (p1: any, p2: any) => {
      if (oneStepTools.has(drawingMode!)) {
        return [p2 || p1];
      }
      if (threeStepTools.has(drawingMode!)) {
        if (drawingMode === 'triangle') {
          const valDelta = (p2.value ?? 0) - (p1.value ?? 0);
          const p3 = {
            timestamp: p1.timestamp,
            dataIndex: p1.dataIndex,
            value: (p1.value ?? 0) + valDelta,
          };
          return [p1, p2, p3];
        }
        // priceChannel & parallelLine: two primary trendline points + 3rd parallel channel offset point
        const offsetVal = Math.abs((p2.value ?? 0) - (p1.value ?? 0)) * 0.35 || Math.max(0.01, Math.abs(p1.value ?? 1) * 0.002);
        const p3 = {
          timestamp: p1.timestamp,
          dataIndex: p1.dataIndex,
          value: (p1.value ?? 0) + offsetVal,
        };
        return [p1, p2, p3];
      }
      return [p1, p2];
    };

    const commitOverlayDrawing = (points: any[], styles?: any) => {
      if (completedByCurrentSession) return;
      completedByCurrentSession = true;

      if (klineOverlay === 'text') {
        setPendingTextOverlay({ name: 'text', points, styles });
        setTextNoteInput('Text Note');
        setDrawingModeRef.current(null);
        return;
      }

      DrawingManager.getInstance().addDrawing({
        type: klineOverlay,
        label: klineOverlay.toUpperCase(),
        locked: false,
        visible: true,
        points,
        styles,
      });
      setDrawingModeRef.current(null);
    };

    // Start standard KLineChart interactive overlay for Click-Move-Click & 1-tap tools
    const pendingId = chart.createOverlay({
      name: klineOverlay,
      onDrawEnd: (event: any) => {
        if (activePendingOverlayIdRef.current === event.overlay?.id) {
          activePendingOverlayIdRef.current = null;
        }
        if (chartRef.current && event.overlay?.id) {
          chartRef.current.removeOverlay(event.overlay.id);
        }
        commitOverlayDrawing(event.overlay?.points || [], event.overlay?.styles);
        return true;
      }
    });
    activePendingOverlayIdRef.current = (pendingId as string) || null;

    // Also support Press -> Drag -> Release seamlessly on desktop mouse and mobile touch
    let dragState: {
      active: boolean;
      startX: number;
      startY: number;
      moved: boolean;
      startPoint: any;
      lastPoint: any;
    } | null = null;

    const cleanupDragPreview = () => {
      if (previewOverlayIdRef.current && chartRef.current) {
        chartRef.current.removeOverlay(previewOverlayIdRef.current);
        previewOverlayIdRef.current = null;
      }
    };

    const startPointerDrag = (clientX: number, clientY: number) => {
      if (completedByCurrentSession) return;
      const pt = convertPixelToPoint(clientX, clientY);
      if (!pt) return;
      dragState = {
        active: true,
        startX: clientX,
        startY: clientY,
        moved: false,
        startPoint: pt,
        lastPoint: pt,
      };
    };

    const movePointerDrag = (clientX: number, clientY: number) => {
      if (!dragState || !dragState.active || completedByCurrentSession) return;
      const dist = Math.hypot(clientX - dragState.startX, clientY - dragState.startY);
      const pt = convertPixelToPoint(clientX, clientY);
      if (!pt) return;
      dragState.lastPoint = pt;

      if (!dragState.moved && dist >= 8) {
        dragState.moved = true;
        if (!oneStepTools.has(drawingMode!)) {
          // Take point 1 from the pending KLineChart overlay if available so anchors align cleanly
          const pendingOverlay = activePendingOverlayIdRef.current
            ? chart.getOverlayById(activePendingOverlayIdRef.current)
            : null;
          if (pendingOverlay?.points?.[0]?.value !== undefined) {
            dragState.startPoint = pendingOverlay.points[0];
          }
          if (activePendingOverlayIdRef.current) {
            chart.removeOverlay(activePendingOverlayIdRef.current);
            activePendingOverlayIdRef.current = null;
          }
          const previewPoints = buildDragPoints(dragState.startPoint, pt);
          const pid = chart.createOverlay({
            name: klineOverlay,
            points: previewPoints,
            lock: true,
          });
          previewOverlayIdRef.current = (pid as string) || null;
        }
      } else if (dragState.moved && !oneStepTools.has(drawingMode!) && previewOverlayIdRef.current) {
        chart.overrideOverlay({
          id: previewOverlayIdRef.current,
          points: buildDragPoints(dragState.startPoint, pt),
        });
      }
    };

    const endPointerDrag = (clientX?: number, clientY?: number) => {
      if (!dragState || !dragState.active) return;
      const currentDrag = dragState;
      dragState = null;

      if (clientX !== undefined && clientY !== undefined) {
        const endPt = convertPixelToPoint(clientX, clientY);
        if (endPt) currentDrag.lastPoint = endPt;
      }

      if (completedByCurrentSession) {
        cleanupDragPreview();
        return;
      }

      if (currentDrag.moved) {
        if (oneStepTools.has(drawingMode!)) {
          if (activePendingOverlayIdRef.current) {
            chart.removeOverlay(activePendingOverlayIdRef.current);
            activePendingOverlayIdRef.current = null;
          }
          commitOverlayDrawing([currentDrag.lastPoint]);
        } else {
          cleanupDragPreview();
          const finalPoints = buildDragPoints(currentDrag.startPoint, currentDrag.lastPoint);
          commitOverlayDrawing(finalPoints);
        }
      } else if (oneStepTools.has(drawingMode!) && activePendingOverlayIdRef.current) {
        // Fallback for 1-step tools if touch/click didn't fire KLineCharts onDrawEnd synchronously
        const pendingOverlay = chart.getOverlayById(activePendingOverlayIdRef.current);
        const pts = pendingOverlay?.points?.length ? pendingOverlay.points : [currentDrag.lastPoint];
        chart.removeOverlay(activePendingOverlayIdRef.current);
        activePendingOverlayIdRef.current = null;
        commitOverlayDrawing(pts, pendingOverlay?.styles);
      }
    };

    const cancelPointerDrag = () => {
      dragState = null;
      cleanupDragPreview();
    };

    const onMouseDown = (e: MouseEvent) => {
      if (e.button !== 0) return;
      if (Date.now() - lastTouchEndTimeRef.current < 450) return;
      startPointerDrag(e.clientX, e.clientY);
    };

    const onWindowMouseMove = (e: MouseEvent) => {
      if (dragState?.active) {
        movePointerDrag(e.clientX, e.clientY);
      }
    };

    const onWindowMouseUp = (e: MouseEvent) => {
      if (Date.now() - lastTouchEndTimeRef.current < 450) return;
      if (dragState?.active) {
        endPointerDrag(e.clientX, e.clientY);
      }
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) {
        cancelPointerDrag();
        return;
      }
      const touch = e.touches[0];
      if (touch) {
        startPointerDrag(touch.clientX, touch.clientY);
      }
    };

    const onWindowTouchMove = (e: TouchEvent) => {
      if (!dragState?.active) return;
      if (e.touches.length !== 1) {
        cancelPointerDrag();
        return;
      }
      e.preventDefault();
      const touch = e.touches[0];
      if (touch) {
        movePointerDrag(touch.clientX, touch.clientY);
      }
    };

    const onWindowTouchEnd = (e: TouchEvent) => {
      lastTouchEndTimeRef.current = Date.now();
      if (dragState?.active) {
        const touch = e.changedTouches[0];
        endPointerDrag(touch?.clientX, touch?.clientY);
      }
    };

    container.addEventListener('mousedown', onMouseDown, false);
    window.addEventListener('mousemove', onWindowMouseMove, false);
    window.addEventListener('mouseup', onWindowMouseUp, false);
    container.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchmove', onWindowTouchMove, { passive: false });
    window.addEventListener('touchend', onWindowTouchEnd, false);
    window.addEventListener('touchcancel', cancelPointerDrag, false);
    window.addEventListener('blur', cancelPointerDrag);

    return () => {
      container.removeEventListener('mousedown', onMouseDown, false);
      window.removeEventListener('mousemove', onWindowMouseMove, false);
      window.removeEventListener('mouseup', onWindowMouseUp, false);
      container.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchmove', onWindowTouchMove);
      window.removeEventListener('touchend', onWindowTouchEnd, false);
      window.removeEventListener('touchcancel', cancelPointerDrag, false);
      window.removeEventListener('blur', cancelPointerDrag);

      cleanupDragPreview();
      if (activePendingOverlayIdRef.current && chartRef.current) {
        chartRef.current.removeOverlay(activePendingOverlayIdRef.current);
        activePendingOverlayIdRef.current = null;
      }
      if (chartRef.current) {
        chartRef.current.setScrollEnabled(true);
      }
      container.style.cursor = '';
      container.style.touchAction = '';
    };
  }, [drawingMode]);

  // Handle freehand Brush, Highlighter, and Eraser tools with global pointer release
  useEffect(() => {
    const container = chartContainerRef.current;
    if (!container) return;
    if (drawingMode !== 'brush' && drawingMode !== 'highlighter' && drawingMode !== 'eraser') {
      return;
    }

    const pointToSegmentDist = (px: number, py: number, x1: number, y1: number, x2: number, y2: number) => {
      const dx = x2 - x1;
      const dy = y2 - y1;
      const lenSq = dx * dx + dy * dy;
      if (lenSq === 0) return Math.hypot(px - x1, py - y1);
      const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
      return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
    };

    const handleEraserAt = (clickX: number, clickY: number): boolean => {
      if (!chartRef.current) return false;
      const drawingsList = DrawingManager.getInstance().getDrawings();

      let closestDrawingId: string | null = null;
      let minDistance = Infinity;

      drawingsList.forEach(draw => {
        if (!draw.points || draw.points.length === 0) return;

        const pixels = draw.points
          .map((p: any) =>
            chartRef.current?.convertToPixel(
              { timestamp: p.timestamp, dataIndex: p.dataIndex, value: p.value },
              { paneId: 'candle_pane' }
            ) as any
          )
          .filter((px: any) => px && (px.x !== undefined || px.y !== undefined));

        if (pixels.length === 0) return;

        if (draw.type === 'horizontalStraightLine' && pixels[0].y !== undefined) {
          const dist = Math.abs(clickY - pixels[0].y);
          if (dist < minDistance) {
            minDistance = dist;
            closestDrawingId = draw.id;
          }
          return;
        }

        if (draw.type === 'verticalStraightLine' && pixels[0].x !== undefined) {
          const dist = Math.abs(clickX - pixels[0].x);
          if (dist < minDistance) {
            minDistance = dist;
            closestDrawingId = draw.id;
          }
          return;
        }

        pixels.forEach((px: any, idx: number) => {
          if (px.x !== undefined && px.y !== undefined) {
            const d = Math.hypot(px.x - clickX, px.y - clickY);
            if (d < minDistance) {
              minDistance = d;
              closestDrawingId = draw.id;
            }
            if (idx > 0) {
              const prev = pixels[idx - 1];
              if (prev.x !== undefined && prev.y !== undefined) {
                const segDist = pointToSegmentDist(clickX, clickY, prev.x, prev.y, px.x, px.y);
                if (segDist < minDistance) {
                  minDistance = segDist;
                  closestDrawingId = draw.id;
                }
              }
            }
          }
        });

        // Also match 4 edges of rectangle if applicable
        if (draw.type === 'rectangle' && pixels.length >= 2 && pixels[0].x !== undefined && pixels[1].x !== undefined) {
          const [p1, p2] = pixels;
          const edges = [
            [p1.x, p1.y, p2.x, p1.y],
            [p2.x, p1.y, p2.x, p2.y],
            [p2.x, p2.y, p1.x, p2.y],
            [p1.x, p2.y, p1.x, p1.y],
          ];
          edges.forEach(([x1, y1, x2, y2]) => {
            const segDist = pointToSegmentDist(clickX, clickY, x1, y1, x2, y2);
            if (segDist < minDistance) {
              minDistance = segDist;
              closestDrawingId = draw.id;
            }
          });
        }
      });

      if (closestDrawingId && minDistance < 24) {
        DrawingManager.getInstance().removeDrawing(closestDrawingId);
        return true;
      }
      return false;
    };

    const convertClampedPoint = (clientX: number, clientY: number) => {
      if (!chartRef.current || !chartContainerRef.current) return null;
      const rect = chartContainerRef.current.getBoundingClientRect();
      const x = Math.max(0, Math.min(rect.width, clientX - rect.left));
      const y = Math.max(0, Math.min(rect.height, clientY - rect.top));
      const coord = (chartRef.current as any).convertFromPixel({ x, y }, { paneId: 'candle_pane' }) as any;
      if (coord && coord.value !== undefined) {
        return {
          timestamp: coord.timestamp,
          dataIndex: coord.dataIndex,
          value: coord.value,
        };
      }
      return null;
    };

    let eraserPressed = false;

    const onDragStart = (clientX: number, clientY: number) => {
      if (!chartRef.current || !chartContainerRef.current) return;

      if (drawingMode === 'eraser') {
        eraserPressed = true;
        const rect = chartContainerRef.current.getBoundingClientRect();
        handleEraserAt(clientX - rect.left, clientY - rect.top);
        return;
      }

      isDrawingBrushRef.current = true;
      brushPointsRef.current = [];

      const pt = convertClampedPoint(clientX, clientY);
      if (pt) {
        brushPointsRef.current.push(pt);
        const overlayName = drawingMode === 'brush' ? 'brush' : 'highlighter';
        const tempId = chartRef.current.createOverlay({
          name: overlayName,
          points: [pt]
        });
        tempBrushOverlayIdRef.current = tempId as any;
      }
    };

    const onDragMove = (clientX: number, clientY: number) => {
      if (drawingMode === 'eraser' && eraserPressed && chartContainerRef.current) {
        const rect = chartContainerRef.current.getBoundingClientRect();
        handleEraserAt(clientX - rect.left, clientY - rect.top);
        return;
      }

      if (!chartRef.current || !isDrawingBrushRef.current || !tempBrushOverlayIdRef.current) return;

      const pt = convertClampedPoint(clientX, clientY);
      if (pt) {
        const lastPt = brushPointsRef.current[brushPointsRef.current.length - 1];
        if (!lastPt || lastPt.timestamp !== pt.timestamp || lastPt.value !== pt.value) {
          brushPointsRef.current.push(pt);

          chartRef.current.overrideOverlay({
            id: tempBrushOverlayIdRef.current,
            points: [...brushPointsRef.current]
          });
        }
      }
    };

    const onDragEnd = () => {
      if (drawingMode === 'eraser') {
        if (eraserPressed) {
          eraserPressed = false;
          setDrawingModeRef.current(null);
        }
        return;
      }

      if (!chartRef.current || !isDrawingBrushRef.current) return;

      isDrawingBrushRef.current = false;

      if (tempBrushOverlayIdRef.current) {
        chartRef.current.removeOverlay(tempBrushOverlayIdRef.current);
        tempBrushOverlayIdRef.current = null;
      }

      if (brushPointsRef.current.length > 1) {
        const type = drawingMode === 'brush' ? 'brush' : 'highlighter';
        const label = drawingMode === 'brush' ? 'BRUSH' : 'HIGHLIGHTER';
        const strokeColor = drawingMode === 'brush' ? '#ef4444' : 'rgba(239, 68, 68, 0.35)';
        const strokeSize = drawingMode === 'brush' ? 2 : 10;

        DrawingManager.getInstance().addDrawing({
          type: type,
          label: label,
          locked: false,
          visible: true,
          points: [...brushPointsRef.current],
          styles: {
            line: {
              color: strokeColor,
              size: strokeSize
            }
          }
        });
      }

      brushPointsRef.current = [];
      setDrawingModeRef.current(null);
    };

    const handleCaptureMouseDown = (e: MouseEvent) => {
      if (e.button !== 0) return;
      if (Date.now() - lastTouchEndTimeRef.current < 450) return;
      e.stopPropagation();
      e.preventDefault();
      onDragStart(e.clientX, e.clientY);
    };

    const handleWindowMouseMove = (e: MouseEvent) => {
      if (isDrawingBrushRef.current || eraserPressed) {
        e.stopPropagation();
        onDragMove(e.clientX, e.clientY);
      }
    };

    const handleWindowMouseUp = (e: MouseEvent) => {
      if (Date.now() - lastTouchEndTimeRef.current < 450) return;
      if (isDrawingBrushRef.current || eraserPressed) {
        e.stopPropagation();
        onDragEnd();
      }
    };

    const handleCaptureTouchStart = (e: TouchEvent) => {
      e.stopPropagation();
      e.preventDefault();
      const touch = e.touches[0];
      if (touch) {
        onDragStart(touch.clientX, touch.clientY);
      }
    };

    const handleWindowTouchMove = (e: TouchEvent) => {
      if (isDrawingBrushRef.current || eraserPressed) {
        e.stopPropagation();
        e.preventDefault();
        const touch = e.touches[0];
        if (touch) {
          onDragMove(touch.clientX, touch.clientY);
        }
      }
    };

    const handleWindowTouchEnd = (e: TouchEvent) => {
      lastTouchEndTimeRef.current = Date.now();
      if (isDrawingBrushRef.current || eraserPressed) {
        e.stopPropagation();
        onDragEnd();
      }
    };

    container.addEventListener('mousedown', handleCaptureMouseDown, true);
    window.addEventListener('mousemove', handleWindowMouseMove, true);
    window.addEventListener('mouseup', handleWindowMouseUp, true);
    container.addEventListener('touchstart', handleCaptureTouchStart, { capture: true, passive: false });
    window.addEventListener('touchmove', handleWindowTouchMove, { capture: true, passive: false });
    window.addEventListener('touchend', handleWindowTouchEnd, true);
    window.addEventListener('touchcancel', handleWindowTouchEnd, true);
    window.addEventListener('blur', onDragEnd);

    return () => {
      container.removeEventListener('mousedown', handleCaptureMouseDown, true);
      window.removeEventListener('mousemove', handleWindowMouseMove, true);
      window.removeEventListener('mouseup', handleWindowMouseUp, true);
      container.removeEventListener('touchstart', handleCaptureTouchStart, true);
      window.removeEventListener('touchmove', handleWindowTouchMove, true);
      window.removeEventListener('touchend', handleWindowTouchEnd, true);
      window.removeEventListener('touchcancel', handleWindowTouchEnd, true);
      window.removeEventListener('blur', onDragEnd);

      isDrawingBrushRef.current = false;
      eraserPressed = false;
      brushPointsRef.current = [];
      if (tempBrushOverlayIdRef.current && chartRef.current) {
        chartRef.current.removeOverlay(tempBrushOverlayIdRef.current);
        tempBrushOverlayIdRef.current = null;
      }
    };
  }, [drawingMode]);

  const getEffectiveSpot = useCallback(() => {
    if (lastPriceRef.current && lastPriceRef.current > 0) return lastPriceRef.current;
    const latest = candlesRef.current[candlesRef.current.length - 1];
    return latest?.close ? Number(latest.close) : 0;
  }, []);

  const getBarrierDecimals = useCallback(() => {
    const raw = barrierRef.current !== undefined && barrierRef.current !== null ? String(barrierRef.current).trim() : '';
    const dotIdx = raw.indexOf('.');
    if (dotIdx !== -1) {
      const fracLen = raw.slice(dotIdx + 1).replace(/[^0-9]/g, '').length;
      if (fracLen >= 2 && fracLen <= 5) return fracLen;
    }
    if (underlying_symbol.startsWith('frx')) {
      const spot = getEffectiveSpot();
      return spot > 0 && spot < 20 ? 5 : 3;
    }
    return 2;
  }, [getEffectiveSpot, underlying_symbol]);

  // Handle Barrier overlay displaying & live synchronization
  useEffect(() => {
    if (!chartRef.current) return;
    if (isDraggingBarrierRef.current) return;

    const removeBarrierOverlay = () => {
      if (barrierOverlayRef.current && chartRef.current) {
        chartRef.current.removeOverlay(barrierOverlayRef.current);
        barrierOverlayRef.current = null;
      }
      currentBarrierLevelRef.current = null;
    };

    if (barrier === undefined || barrier === null || barrier === '') {
      removeBarrierOverlay();
      return;
    }

    const spot = lastPrice > 0 ? lastPrice : (candles[candles.length - 1]?.close || 0);
    const barrierStr = barrier.toString().trim();
    let barrierLevel: number;
    let offsetLabel = '';

    if (barrierStr.startsWith('+') || barrierStr.startsWith('-')) {
      const parsedOffset = parseFloat(barrierStr);
      if (isNaN(parsedOffset) || spot <= 0) {
        removeBarrierOverlay();
        return;
      }
      barrierLevel = spot + parsedOffset;
      offsetLabel = barrierStr;
    } else {
      barrierLevel = parseFloat(barrierStr);
    }

    if (isNaN(barrierLevel) || barrierLevel <= 0) {
      removeBarrierOverlay();
      return;
    }

    currentBarrierLevelRef.current = barrierLevel;
    const overlayPayload = {
      name: 'barrier',
      points: [{ value: barrierLevel }],
      styles: {
        line: {
          color: '#f59e0b',
          size: 2
        }
      },
      extendData: {
        editable: Boolean(barrierEditable && onBarrierChange),
        offsetLabel,
        dragging: false,
      },
      lock: true
    };

    if (barrierOverlayRef.current && chartRef.current.getOverlayById(barrierOverlayRef.current)) {
      chartRef.current.overrideOverlay({
        id: barrierOverlayRef.current,
        ...overlayPayload,
      });
    } else {
      const id = chartRef.current.createOverlay(overlayPayload);
      barrierOverlayRef.current = id as string;
    }
  }, [barrier, lastPrice, candles, barrierEditable, onBarrierChange]);

  // Handle dragging the Barrier line by hand (desktop mouse & mobile touch)
  useEffect(() => {
    const container = chartContainerRef.current;
    if (!container || drawingMode || !barrierEditable || !onBarrierChange) return;
    if (barrier === undefined || barrier === null || barrier === '') return;

    let rafUpdateId: number | null = null;
    let pendingOffsetStr: string | null = null;
    let lastCommittedOffset: string | null = null;

    const getBarrierPixelY = (): number | null => {
      if (!chartRef.current || currentBarrierLevelRef.current === null) return null;
      const px = chartRef.current.convertToPixel(
        [{ value: currentBarrierLevelRef.current }],
        { paneId: 'candle_pane' }
      );
      const firstPx = Array.isArray(px) ? px[0] : px;
      return typeof firstPx?.y === 'number' && Number.isFinite(firstPx.y) ? firstPx.y : null;
    };

    const computePriceAtClientY = (clientY: number): number | null => {
      if (!chartRef.current || !chartContainerRef.current) return null;
      const rect = chartContainerRef.current.getBoundingClientRect();
      const clampedY = Math.max(8, Math.min(rect.height - 8, clientY - rect.top));
      const coord = chartRef.current.convertFromPixel(
        [{ x: rect.width * 0.5, y: clampedY }],
        { paneId: 'candle_pane' }
      );
      const firstCoord = Array.isArray(coord) ? coord[0] : coord;
      if (typeof firstCoord?.value === 'number' && Number.isFinite(firstCoord.value) && firstCoord.value > 0) {
        return firstCoord.value;
      }
      return null;
    };

    const updateBarrierFromDrag = (clientY: number, commitImmediate = false) => {
      const price = computePriceAtClientY(clientY);
      if (price === null || !chartRef.current) return;

      const spot = getEffectiveSpot();
      const decimals = getBarrierDecimals();
      let formattedOffset = '';
      if (spot > 0) {
        const diff = price - spot;
        const sign = diff >= 0 ? '+' : '';
        formattedOffset = `${sign}${diff.toFixed(decimals)}`;
      } else {
        formattedOffset = price.toFixed(decimals);
      }

      currentBarrierLevelRef.current = price;
      lastCommittedOffset = formattedOffset;

      if (barrierOverlayRef.current && chartRef.current.getOverlayById(barrierOverlayRef.current)) {
        chartRef.current.overrideOverlay({
          id: barrierOverlayRef.current,
          points: [{ value: price }],
          extendData: {
            editable: true,
            offsetLabel: formattedOffset,
            dragging: true,
          },
        });
      }

      pendingOffsetStr = formattedOffset;
      if (commitImmediate) {
        if (rafUpdateId !== null) {
          cancelAnimationFrame(rafUpdateId);
          rafUpdateId = null;
        }
        onBarrierChangeRef.current?.(formattedOffset);
      } else if (rafUpdateId === null) {
        rafUpdateId = requestAnimationFrame(() => {
          rafUpdateId = null;
          if (pendingOffsetStr !== null) {
            onBarrierChangeRef.current?.(pendingOffsetStr);
          }
        });
      }
    };

    const finishDrag = (clientY?: number) => {
      if (!isDraggingBarrierRef.current) return;
      if (clientY !== undefined) {
        updateBarrierFromDrag(clientY, true);
      } else if (lastCommittedOffset !== null) {
        onBarrierChangeRef.current?.(lastCommittedOffset);
      }
      isDraggingBarrierRef.current = false;
      chartRef.current?.setScrollEnabled(true);
      container.style.cursor = '';

      if (barrierOverlayRef.current && chartRef.current?.getOverlayById(barrierOverlayRef.current)) {
        chartRef.current.overrideOverlay({
          id: barrierOverlayRef.current,
          points: [{ value: currentBarrierLevelRef.current ?? 0 }],
          extendData: {
            editable: true,
            offsetLabel: lastCommittedOffset || '',
            dragging: false,
          },
        });
      }
    };

    const isNearBarrier = (clientY: number, tolerancePx: number): boolean => {
      const barrierY = getBarrierPixelY();
      if (barrierY === null || !chartContainerRef.current) return false;
      const rect = chartContainerRef.current.getBoundingClientRect();
      const localY = clientY - rect.top;
      return Math.abs(localY - barrierY) <= tolerancePx;
    };

    const onCaptureMouseDown = (e: MouseEvent) => {
      if (e.button !== 0) return;
      if (isNearBarrier(e.clientY, 16)) {
        e.stopPropagation();
        e.preventDefault();
        isDraggingBarrierRef.current = true;
        chartRef.current?.setScrollEnabled(false);
        container.style.cursor = 'ns-resize';
        updateBarrierFromDrag(e.clientY);
      }
    };

    const onWindowMouseMove = (e: MouseEvent) => {
      if (isDraggingBarrierRef.current) {
        e.stopPropagation();
        e.preventDefault();
        updateBarrierFromDrag(e.clientY);
        return;
      }
      if (!container.contains(e.target as Node)) return;
      container.style.cursor = isNearBarrier(e.clientY, 14) ? 'ns-resize' : '';
    };

    const onWindowMouseUp = (e: MouseEvent) => {
      if (isDraggingBarrierRef.current) {
        e.stopPropagation();
        finishDrag(e.clientY);
      }
    };

    const onCaptureTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      const t = e.touches[0];
      if (t && isNearBarrier(t.clientY, 22)) {
        e.stopPropagation();
        e.preventDefault();
        isDraggingBarrierRef.current = true;
        chartRef.current?.setScrollEnabled(false);
        updateBarrierFromDrag(t.clientY);
      }
    };

    const onWindowTouchMove = (e: TouchEvent) => {
      if (!isDraggingBarrierRef.current) return;
      if (e.touches.length !== 1) {
        finishDrag();
        return;
      }
      e.stopPropagation();
      e.preventDefault();
      const t = e.touches[0];
      if (t) updateBarrierFromDrag(t.clientY);
    };

    const onWindowTouchEnd = (e: TouchEvent) => {
      if (!isDraggingBarrierRef.current) return;
      e.stopPropagation();
      const t = e.changedTouches[0];
      finishDrag(t?.clientY);
    };

    const onWindowBlur = () => finishDrag();

    container.addEventListener('mousedown', onCaptureMouseDown, true);
    window.addEventListener('mousemove', onWindowMouseMove, true);
    window.addEventListener('mouseup', onWindowMouseUp, true);
    container.addEventListener('touchstart', onCaptureTouchStart, { capture: true, passive: false });
    window.addEventListener('touchmove', onWindowTouchMove, { capture: true, passive: false });
    window.addEventListener('touchend', onWindowTouchEnd, true);
    window.addEventListener('touchcancel', onWindowBlur, true);
    window.addEventListener('blur', onWindowBlur);

    return () => {
      if (rafUpdateId !== null) cancelAnimationFrame(rafUpdateId);
      container.removeEventListener('mousedown', onCaptureMouseDown, true);
      window.removeEventListener('mousemove', onWindowMouseMove, true);
      window.removeEventListener('mouseup', onWindowMouseUp, true);
      container.removeEventListener('touchstart', onCaptureTouchStart, true);
      window.removeEventListener('touchmove', onWindowTouchMove, true);
      window.removeEventListener('touchend', onWindowTouchEnd, true);
      window.removeEventListener('touchcancel', onWindowBlur, true);
      window.removeEventListener('blur', onWindowBlur);
      if (isDraggingBarrierRef.current) {
        isDraggingBarrierRef.current = false;
        chartRef.current?.setScrollEnabled(true);
      }
      container.style.cursor = '';
    };
  }, [drawingMode, barrierEditable, onBarrierChange, barrier, getEffectiveSpot, getBarrierDecimals]);

  const [positionClockTick, setPositionClockTick] = useState(0);

  useEffect(() => {
    if (!chartRef.current) return;
    if (!isUserPannedRef.current) {
      isProgrammaticScrollRef.current = true;
      try {
        chartRef.current.setOffsetRightDistance(openPositions.length > 0 ? 150 : 60);
      } finally {
        isProgrammaticScrollRef.current = false;
      }
    }
    if (openPositions.length === 0) return;

    const timer = setInterval(() => {
      setPositionClockTick((t) => (t + 1) % 1000000);
    }, 1000);
    return () => clearInterval(timer);
  }, [openPositions.length]);

  // Handle Open Positions drawing (Start Time, End Time & Entry Spot span)
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;

    const activeIds = new Set<string>();
    const dataList = chart.getDataList() || [];

    const getBarIntervalSec = (): number => {
      if (timeframe.endsWith('t')) {
        if (dataList.length >= 2) {
          const sampleCount = Math.min(10, dataList.length - 1);
          const spanMs =
            Number(dataList[dataList.length - 1].timestamp) -
            Number(dataList[dataList.length - 1 - sampleCount].timestamp);
          if (spanMs > 0) {
            return Math.max(0.5, Math.min(5, spanMs / (sampleCount * 1000)));
          }
        }
        return 1;
      }
      const num = parseInt(timeframe, 10) || 1;
      if (timeframe.endsWith('h')) return num * 3600;
      return num * 60;
    };

    const barIntervalSec = getBarIntervalSec();
    const intervalMs = barIntervalSec * 1000;
    const lastIdx = dataList.length - 1;
    const lastBarTs = lastIdx >= 0 ? Number(dataList[lastIdx].timestamp) : Date.now();

    const toDataIndex = (tsSec: number): number => {
      const tsMs = tsSec * 1000;
      if (dataList.length === 0) return 0;
      if (tsMs >= lastBarTs) {
        return lastIdx + (tsMs - lastBarTs) / intervalMs;
      }
      let lo = 0;
      let hi = lastIdx;
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (Number(dataList[mid].timestamp) <= tsMs) {
          lo = mid;
        } else {
          hi = mid - 1;
        }
      }
      const baseTs = Number(dataList[lo].timestamp);
      const frac = intervalMs > 0 ? Math.max(-0.5, Math.min(0.99, (tsMs - baseTs) / intervalMs)) : 0;
      return lo + frac;
    };

    const nowSec = Math.floor(Date.now() / 1000);

    openPositions.forEach((pos, idx) => {
      const contractKey = String(pos.contract_id || pos.id || `pos_${idx}`);
      const entryPrice = parseFloat(
        String(
          pos.entry_spot ??
          pos.entry_tick ??
          pos.entry_price ??
          pos.current_spot ??
          pos.barrier ??
          '0'
        )
      );
      if (!entryPrice || isNaN(entryPrice)) return;

      const currentPrice = lastPrice;
      const contractType = String(pos.contract_type || pos.type || 'CALL').toUpperCase();
      const isCall =
        contractType === 'CALL' ||
        contractType === 'HIGHER' ||
        contractType === 'TOUCH' ||
        contractType === 'ONETOUCH';
      const rawProfit = pos.profit !== undefined && pos.profit !== null ? Number(pos.profit) : NaN;
      const profit = Number.isFinite(rawProfit)
        ? rawProfit
        : (currentPrice - entryPrice) * (isCall ? 1 : -1);

      const startTimeSec = Number(pos.date_start || pos.purchase_time || pos.entry_tick_time || nowSec);
      const durationSec = Number(
        pos.duration || (pos.date_expiry ? Math.max(5, Number(pos.date_expiry) - startTimeSec) : 30)
      );
      const expiryTimeSec = Number(pos.date_expiry || startTimeSec + durationSec);
      const remainingSec = Math.max(0, expiryTimeSec - nowSec);

      const startDataIndex = toDataIndex(startTimeSec);
      const expiryDataIndex = toDataIndex(expiryTimeSec);

      activeIds.add(contractKey);

      const overlayPayload = {
        name: 'tradeLine',
        points: [
          { dataIndex: startDataIndex, value: entryPrice },
          { dataIndex: expiryDataIndex, value: entryPrice },
        ],
        extendData: {
          contractId: contractKey,
          entryPrice,
          profit,
          contractType,
          durationSec,
          startTimeSec,
          expiryTimeSec,
          remainingSec,
          tradeIndex: idx,
        },
        lock: true,
      };

      const existingOverlayId = positionOverlaysRef.current[contractKey];
      if (existingOverlayId && chart.getOverlayById(existingOverlayId)) {
        chart.overrideOverlay({
          id: existingOverlayId,
          ...overlayPayload,
        });
      } else {
        const createdId = chart.createOverlay(overlayPayload);
        if (createdId) {
          positionOverlaysRef.current[contractKey] = createdId as string;
        }
      }
    });

    Object.keys(positionOverlaysRef.current).forEach((key) => {
      if (!activeIds.has(key)) {
        chart.removeOverlay(positionOverlaysRef.current[key]);
        delete positionOverlaysRef.current[key];
      }
    });
  }, [openPositions, lastPrice, candles, timeframe, positionClockTick]);

  // Handle Dragging bottom layout panel
  const startDragBottom = (e: React.MouseEvent) => {
    e.preventDefault();
    setIsDraggingBottom(true);
  };

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!isDraggingBottom) return;
      const terminalElement = document.querySelector('.terminal-container');
      if (terminalElement) {
        const bounds = terminalElement.getBoundingClientRect();
        const height = bounds.bottom - e.clientY;
        setBottomHeight(Math.max(60, Math.min(300, height)));
      }
    };

    const handleMouseUp = () => {
      setIsDraggingBottom(false);
    };

    if (isDraggingBottom) {
      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleMouseUp);
    }
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isDraggingBottom]);

  // Formatting date for list views
  const formatEpoch = (epoch: number) => {
    return format(epoch * 1000, 'HH:mm:ss');
  };

  // Render Custom Indicator Legend overlay
  const formatIndicatorNameAndParams = (ind: any) => {
    const type = ind.type;
    let paramsStr = '';
    if (ind.params && Array.isArray(ind.params) && ind.params.length > 0) {
      paramsStr = `(${ind.params.join(',')})`;
    } else {
      const defaultParams = DEFAULT_PARAMS_MAP[type];
      if (defaultParams) {
        paramsStr = `(${defaultParams.map((p: any) => p.value).join(',')})`;
      }
    }
    return `${type}${paramsStr}`;
  };

  const activeDataIndex = useMemo(() => {
    if (!chartRef.current) return -1;
    const dataList = chartRef.current.getDataList();
    if (dataList.length === 0) return -1;

    if (hoveredDataIndex !== null && hoveredDataIndex >= 0 && hoveredDataIndex < dataList.length) {
      return hoveredDataIndex;
    }

    if (crosshairData && crosshairData.time) {
      const targetTime = typeof crosshairData.time === 'number' 
        ? crosshairData.time 
        : new Date(crosshairData.time).getTime();
      const idx = dataList.findIndex((d: any) => d.timestamp === targetTime);
      if (idx !== -1) return idx;
    }

    return dataList.length - 1;
  }, [crosshairData, hoveredDataIndex, latestCandle]);

  const renderIndicatorValues = (ind: any, dataIndex: number | null) => {
    if (!chartRef.current || dataIndex === null || dataIndex < 0) return null;
    try {
      const found: any = chartRef.current.getIndicatorByPaneId(ind.paneId, ind.type);
      let indicatorObj: any = found;
      if (found instanceof Map) {
        const firstMap = found as Map<string, any>;
        indicatorObj = firstMap.get(ind.type) || Array.from(firstMap.values())[0];
        if (indicatorObj instanceof Map) {
          const innerMap = indicatorObj as Map<string, any>;
          indicatorObj = innerMap.get(ind.type) || Array.from(innerMap.values())[0];
        }
      }
      const result = indicatorObj?.result;
      if (!Array.isArray(result) || dataIndex >= result.length) return null;
      const val = result[dataIndex];
      if (val === undefined || val === null) return null;
      
      if (typeof val === 'number') {
        return (
          <span className="text-[9px] font-mono font-bold text-gray-400">
            {val.toFixed(2)}
          </span>
        );
      }
      
      if (typeof val === 'object') {
        const keys = Object.keys(val).filter(k => typeof val[k] === 'number');
        if (keys.length === 0) return null;
        return (
          <div className="flex flex-wrap gap-x-2 gap-y-0.5">
            {keys.map(k => {
              const numVal = val[k];
              let colorClass = 'text-gray-400';
              const kUpper = k.toUpperCase();
              if (kUpper.includes('UP')) colorClass = 'text-amber-500';
              else if (kUpper.includes('DN')) colorClass = 'text-blue-500';
              else if (kUpper.includes('MID')) colorClass = 'text-purple-400';
              else if (kUpper.includes('DIFF') || kUpper.includes('MACD')) colorClass = 'text-red-400';
              else if (kUpper.includes('DEA')) colorClass = 'text-emerald-400';
              
              return (
                <span key={k} className="text-[9px] font-mono font-bold whitespace-nowrap">
                  <span className="text-gray-500">{kUpper}:</span>{' '}
                  <span className={colorClass}>{numVal.toFixed(2)}</span>
                </span>
              );
            })}
          </div>
        );
      }
    } catch (e) {
      console.error(e);
    }
    return null;
  };

  const handleEditLegendClick = (id: string, currentParams: any[], type: string) => {
    setEditingIndicatorId(id);
    const defaultParams = DEFAULT_PARAMS_MAP[type] || [];
    const list = defaultParams.map((def, idx) => {
      const actualVal = (currentParams && currentParams[idx] !== undefined) 
        ? currentParams[idx] 
        : def.value;
      return {
        label: def.label,
        value: actualVal
      };
    });
    
    if (list.length === 0 && currentParams && currentParams.length > 0) {
      currentParams.forEach((val, idx) => {
        list.push({
          label: `Param ${idx + 1}`,
          value: val
        });
      });
    }
    setEditingIndicatorParams(list);
  };

  const displayedLegendIndicators = useMemo(() => {
    if (isIndicatorLegendExpanded) {
      return activeIndicators;
    }
    return activeIndicators.slice(0, 3);
  }, [activeIndicators, isIndicatorLegendExpanded]);

  return (
    <div className="terminal-container klinecharts-container w-full h-full flex flex-col relative bg-[#0b0e14] border border-white/5 overflow-hidden rounded-xl md:rounded-3xl shadow-2xl">
      {/* 1. TOP TOOLBAR */}
      <ChartToolbar
        timeframe={timeframe}
        onTimeframeChange={onTimeframeChange}
        selectedSymbol={underlying_symbol}
        onMarketSelectorOpen={() => {
          if (onMarketSelectorOpen) {
            onMarketSelectorOpen();
          } else {
            window.dispatchEvent(new CustomEvent('OPEN_MARKET_SELECTOR'));
          }
        }}
        onTabChange={(tab) => {
          setActiveSidebarTab(tab);
        }}
        activeSidebarTab={activeSidebarTab}
        isSidebarOpen={isSidebarOpen}
        setSidebarOpen={setSidebarOpen}
        onSymbolSelect={(sym) => {
          onTimeframeChange(timeframe); // Re-trigger tick
          if (onSymbolSelect) {
            onSymbolSelect(sym);
          } else {
            window.dispatchEvent(new CustomEvent('SELECT_SYMBOL_DIRECT', { detail: sym }));
          }
        }}
        onRefresh={handleManualRefresh}
        onIndicatorsClick={onIndicatorsClick}
        onDrawingsClick={onDrawingsClick}
        onSettingsClick={onSettingsClick}
        onAIClick={onAIClick}
      />

      {/* 2. BODY LAYOUT (Left Toolbar + Chart Area + Right Collapsible Sidebar) */}
      <div className="flex-1 min-h-0 flex relative">
        
        {/* LEFT TOOLBAR (Drawing tools column) */}
        <DrawingToolbar drawingMode={drawingMode} setDrawingMode={setDrawingMode} />

        {/* MIDDLE COLUMN: (Chart Canvas container + Bottom Panels) */}
        <div className="flex-1 min-w-0 flex flex-col relative bg-[#07090e]">
          
          {/* Main Chart Canvas container */}
          <div className="flex-1 min-h-0 relative">
            <div ref={chartContainerRef} className="absolute inset-0 z-10" />

            {/* Price badge floating at the top-right of chart */}
            <div className="absolute top-3 right-3 z-20 pointer-events-none">
              <div className="bg-black/45 backdrop-blur-md px-2.5 py-1 rounded-lg border border-white/5 flex items-center gap-1.5 shadow-lg">
                <div className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse" />
                <span className="text-[10px] font-mono font-black text-white tabular-nums">
                  {lastPrice.toFixed(4)}
                </span>
              </div>
            </div>

            {/* Bottom Center Floating Refresh Button */}
            <div className="absolute bottom-6 left-1/2 -translate-x-1/2 z-20 pointer-events-auto">
              <button
                onClick={handleManualRefresh}
                className="p-2.5 bg-[#10141d]/90 hover:bg-[#181f2d] backdrop-blur-md border border-white/10 hover:border-violet-500/40 rounded-full text-gray-300 hover:text-white flex items-center justify-center shadow-xl hover:shadow-violet-500/10 transition-all cursor-pointer group"
                title="Refresh Chart"
              >
                <RefreshCw className={`w-4 h-4 text-violet-400 ${isLoading ? 'animate-spin' : 'group-hover:rotate-180 transition-transform duration-500'}`} />
              </button>
            </div>

            {/* Custom Active Indicators Legend Overlay */}
            <IndicatorLayer
              activeIndicators={activeIndicators}
              displayedLegendIndicators={displayedLegendIndicators}
              toggleIndicatorVisibility={toggleIndicatorVisibility}
              handleEditLegendClick={handleEditLegendClick}
              removeIndicatorFromChart={removeIndicatorFromChart}
              activeDataIndex={activeDataIndex}
              renderIndicatorValues={renderIndicatorValues}
              isIndicatorLegendExpanded={isIndicatorLegendExpanded}
              setIsIndicatorLegendExpanded={setIsIndicatorLegendExpanded}
              DEFAULT_PARAMS_MAP={DEFAULT_PARAMS_MAP}
            />

            {/* Drawing Mode Guide Layer Overlay */}
            <DrawingLayer
              drawingMode={drawingMode}
              setDrawingMode={setDrawingMode}
            />

            {/* Inline Text Note Annotation Modal */}
            {pendingTextOverlay && (
              <div className="fixed inset-0 flex items-center justify-center bg-black/80 backdrop-blur-md z-[220] pointer-events-auto p-4 select-none">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const trimmed = textNoteInput.trim() || 'Text Note';
                    DrawingManager.getInstance().addDrawing({
                      type: 'text',
                      label: trimmed.toUpperCase(),
                      locked: false,
                      visible: true,
                      points: pendingTextOverlay.points,
                      styles: {
                        ...pendingTextOverlay.styles,
                        text: {
                          ...pendingTextOverlay.styles?.text,
                          content: trimmed,
                          color: '#ffffff',
                        },
                      },
                    });
                    setPendingTextOverlay(null);
                  }}
                  className="bg-[#111622] border border-white/10 rounded-3xl p-5 w-80 shadow-2xl flex flex-col gap-4"
                >
                  <div className="flex items-center justify-between border-b border-white/5 pb-2">
                    <span className="text-[10px] font-black uppercase tracking-widest text-red-500">
                      Add Chart Text Note
                    </span>
                    <button
                      type="button"
                      onClick={() => setPendingTextOverlay(null)}
                      className="p-1 hover:bg-white/5 rounded-md text-gray-400 hover:text-white transition-colors"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <input
                    type="text"
                    autoFocus
                    maxLength={80}
                    value={textNoteInput}
                    onChange={(e) => setTextNoteInput(e.target.value)}
                    placeholder="Enter annotation text..."
                    className="w-full bg-[#0b0e14] border border-white/15 rounded-xl px-3 py-2 text-xs font-bold text-white outline-none focus:border-red-500/50"
                  />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setPendingTextOverlay(null)}
                      className="flex-1 py-2 bg-white/5 hover:bg-white/10 border border-white/5 rounded-2xl text-[9px] font-black uppercase text-gray-300 tracking-wider transition-all"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="flex-1 py-2 bg-red-600 hover:bg-red-700 text-white rounded-2xl text-[9px] font-black uppercase tracking-wider transition-all shadow-lg shadow-red-600/15"
                    >
                      Save Note
                    </button>
                  </div>
                </form>
              </div>
            )}

            {/* Inline Indicator Parameters Editor Modal */}
            {editingIndicatorId && (
              <div className="fixed inset-0 flex items-center justify-center bg-black/80 backdrop-blur-md z-[220] pointer-events-auto p-4 select-none">
                <div className="bg-[#111622] border border-white/10 rounded-3xl p-5 w-72 shadow-2xl flex flex-col gap-4 animate-in fade-in zoom-in duration-150">
                  <div className="flex items-center justify-between border-b border-white/5 pb-2">
                    <span className="text-[10px] font-black uppercase tracking-widest text-red-500">
                      Edit {activeIndicators.find(i => i.id === editingIndicatorId)?.type} Params
                    </span>
                    <button 
                      onClick={() => setEditingIndicatorId(null)}
                      className="p-1 hover:bg-white/5 rounded-md text-gray-400 hover:text-white transition-colors cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  
                  <div className="space-y-3 max-h-48 overflow-y-auto no-scrollbar py-1">
                    {editingIndicatorParams.map((param, idx) => (
                      <div key={idx} className="flex items-center justify-between gap-4">
                        <span className="text-[9px] font-bold text-gray-400 uppercase tracking-wider">{param.label}</span>
                        <input
                          type="number"
                          value={param.value}
                          onChange={(e) => {
                            const val = parseFloat(e.target.value) || 0;
                            setEditingIndicatorParams(prev => prev.map((p, i) => i === idx ? { ...p, value: val } : p));
                          }}
                          className="w-20 bg-[#0b0e14] border border-white/15 rounded-xl px-2.5 py-1 text-right text-[10px] font-mono font-bold text-white outline-none focus:border-red-500/50"
                        />
                      </div>
                    ))}
                  </div>

                  <div className="flex gap-2 pt-2 border-t border-white/5">
                    <button
                      onClick={() => setEditingIndicatorId(null)}
                      className="flex-1 py-2 bg-white/5 hover:bg-white/10 border border-white/5 rounded-2xl text-[9px] font-black uppercase text-gray-300 tracking-wider transition-all cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      onClick={() => {
                        const numericArray = editingIndicatorParams.map(item => item.value);
                        setIndicatorParams(editingIndicatorId, numericArray);
                        setEditingIndicatorId(null);
                      }}
                      className="flex-1 py-2 bg-red-600 hover:bg-red-700 text-white rounded-2xl text-[9px] font-black uppercase tracking-wider transition-all shadow-lg shadow-red-600/15 cursor-pointer"
                    >
                      Apply
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Loading / Error overlay states */}
            {isLoading && !chartError && (
              <div className="absolute inset-0 flex items-center justify-center bg-[#0b0e14]/90 backdrop-blur-sm z-30">
                <div className="flex flex-col items-center gap-3">
                  <div className="w-8 h-8 border-4 border-red-500 border-t-transparent rounded-full animate-spin" />
                  <span className="text-[10px] font-black text-white uppercase tracking-widest">Loading Market Data...</span>
                </div>
              </div>
            )}

            {chartError && (
              <div className="absolute inset-0 flex items-center justify-center bg-[#0b0e14]/90 backdrop-blur-sm z-30 p-6">
                <div className="flex flex-col items-center gap-4 max-w-xs text-center">
                  <AlertCircle className="w-12 h-12 text-red-500" />
                  <div className="space-y-1">
                    <h3 className="text-sm font-black text-white uppercase tracking-widest">Feed Offline</h3>
                    <p className="text-[10px] font-bold text-gray-500 uppercase leading-relaxed">{chartError}</p>
                  </div>
                  <button 
                    onClick={handleManualRefresh}
                    className="px-6 py-2 bg-red-600 hover:bg-red-700 text-white text-[10px] font-black uppercase tracking-widest rounded-xl transition-all shadow-lg shadow-red-600/10"
                  >
                    Retry connection
                  </button>
                </div>
              </div>
            )}
          </div>




        </div>

        {/* 3. RIGHT COLLAPSIBLE SIDEBAR PANEL (Indicators, Settings, Properties, Alerts, Templates) */}
        {isSidebarOpen && (
          <>
            <div
              className="lg:hidden absolute inset-0 bg-black/50 backdrop-blur-[1px] z-30"
              onClick={() => setSidebarOpen(false)}
            />
            <div className="absolute inset-y-0 right-0 lg:static w-72 max-w-[85vw] bg-[#0b0e14] border-l border-white/10 lg:border-white/5 flex flex-col justify-between select-none z-40 shadow-2xl lg:shadow-none animate-in slide-in-from-right duration-200">
            {/* Sidebar Tabs Headers */}
            <div className="h-10 bg-[#111620] border-b border-white/5 flex items-center justify-between px-3">
              <span className="text-[10px] font-black text-white uppercase tracking-wider flex items-center gap-1.5">
                <Sliders className="w-3.5 h-3.5 text-red-500" />
                {activeSidebarTab}
              </span>
              <button
                onClick={() => setSidebarOpen(false)}
                className="p-1 hover:bg-white/5 rounded-md text-gray-500 hover:text-white transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Tabs List */}
            <div className="flex border-b border-white/5 bg-[#0e131d] px-2 py-1 gap-1 overflow-x-auto no-scrollbar">
              {(['indicators', 'drawings', 'settings', 'templates', 'ai'] as const).map(tab => (
                <button
                  key={tab}
                  onClick={() => setActiveSidebarTab(tab)}
                  className={`flex-shrink-0 px-2.5 py-1.5 rounded-lg text-[9px] font-black uppercase tracking-wider transition-all text-center border ${
                    activeSidebarTab === tab
                      ? tab === 'ai'
                        ? 'bg-violet-600/10 border-violet-500/25 text-violet-400'
                        : 'bg-red-600/10 border-red-500/25 text-red-500'
                      : 'bg-transparent border-transparent text-gray-500 hover:text-white'
                  }`}
                >
                  {tab === 'indicators' && 'Indicators'}
                  {tab === 'drawings' && 'Drawing'}
                  {tab === 'settings' && 'Settings'}
                  {tab === 'templates' && 'Templates'}
                  {tab === 'ai' && 'AI'}
                </button>
              ))}
            </div>

            {/* Active Tab Panel Content */}
            <div className="flex-1 min-h-0 bg-[#07090e]">
              {activeSidebarTab === 'indicators' && <IndicatorLibrary />}
              {activeSidebarTab === 'drawings' && <DrawingProperties />}
              {activeSidebarTab === 'settings' && <ChartSettings />}
              {activeSidebarTab === 'ai' && <AISignalPanel symbol={underlying_symbol} timeframe={timeframe} candles={candles} />}
              {activeSidebarTab === 'templates' && (
                <div className="p-4 space-y-4 h-full flex flex-col min-h-0 text-gray-300">
                  {/* Save Current Template Form */}
                  <form onSubmit={handleSaveCurrentTemplate} className="bg-white/5 border border-white/5 rounded-2xl p-3 space-y-2 flex-shrink-0">
                    <span className="text-[9px] font-black uppercase tracking-widest text-red-500 block mb-1">Save Active Indicators</span>
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        placeholder="Template Name..."
                        value={newTemplateName}
                        onChange={(e) => setNewTemplateName(e.target.value)}
                        className="flex-1 bg-[#0b0e14]/50 border border-white/10 rounded-xl px-2.5 py-1.5 text-[10px] font-bold outline-none focus:border-red-500/50"
                      />
                      <button
                        type="submit"
                        disabled={activeIndicators.length === 0}
                        className="px-3 bg-red-600 hover:bg-red-700 disabled:opacity-40 text-white rounded-xl text-[9px] font-black uppercase transition-all flex items-center justify-center gap-1 shadow-lg shadow-red-600/15"
                      >
                        <Plus className="w-3 h-3" />
                        Save
                      </button>
                    </div>
                    <span className="text-[7px] text-gray-500 font-bold uppercase block">
                      Active: {activeIndicators.length > 0 ? activeIndicators.map(i => i.type).join(', ') : 'None'}
                    </span>
                    {templateNotice && (
                      <span className="text-[9px] text-amber-400 font-bold block">{templateNotice}</span>
                    )}
                  </form>

                  <div className="h-px bg-white/5 flex-shrink-0" />

                  {/* Templates List */}
                  <div className="flex-1 overflow-y-auto no-scrollbar space-y-2 pb-24">
                    <h3 className="text-xs font-black uppercase tracking-widest text-gray-500 flex items-center gap-1.5 mb-2">
                      <Sparkles className="w-3.5 h-3.5" />
                      Select Template
                    </h3>

                    <div className="flex flex-col gap-1.5">
                      {chartTemplates.map(tpl => {
                        const isCustom = tpl.id.startsWith('tpl_');
                        return (
                          <div 
                            key={tpl.id}
                            onClick={() => handleApplyTemplate(tpl)}
                            className="bg-[#141922]/40 hover:bg-[#141922] border border-white/5 p-3 rounded-2xl text-left w-full transition-all group cursor-pointer flex items-center justify-between"
                          >
                            <div className="flex-1 min-w-0 pr-2">
                              <p className="text-xs font-black text-white uppercase group-hover:text-red-500 transition-colors truncate">
                                {tpl.name}
                              </p>
                              <div className="flex items-center gap-1 mt-0.5 flex-wrap">
                                {tpl.indicators.map((ind, i) => (
                                  <span key={i} className="text-[7px] font-black px-1 py-0.2 rounded bg-white/5 text-gray-400 uppercase">
                                    {ind}
                                  </span>
                                ))}
                                {isCustom && (
                                  <span className="text-[7px] font-black px-1 py-0.2 rounded bg-red-600/10 text-red-500 uppercase">
                                    Custom
                                  </span>
                                )}
                              </div>
                            </div>

                            {isCustom && (
                              <button
                                onClick={(e) => handleDeleteTemplate(tpl.id, e)}
                                className="p-1.5 bg-red-600/10 hover:bg-red-600/20 text-red-500 rounded-lg transition-all"
                                title="Delete template"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
          </>
        )}
      </div>

      {/* 4. BOTTOM STATUS BAR (OHLC & telemetry data info) */}
      <StatusBar
        isConnected={isConnected}
        underlying_symbol={underlying_symbol}
        timeframe={timeframe}
        ohlc={latestCandle}
        crosshairData={crosshairData}
      />
    </div>
  );
};

export default TradingChart;
