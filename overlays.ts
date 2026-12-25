
import { registerOverlay } from 'klinecharts';

export const registerCustomOverlays = () => {
  // Arrow Overlay
  registerOverlay({
    name: 'arrow',
    totalStep: 3,
    needDefaultPointFigure: true,
    needDefaultXAxisFigure: true,
    needDefaultYAxisFigure: true,
    createPointFigures: ({ coordinates, overlay }) => {
      if (coordinates.length > 0) {
        const x1 = coordinates[0].x;
        const y1 = coordinates[0].y;
        const x2 = coordinates[1]?.x ?? x1;
        const y2 = coordinates[1]?.y ?? y1;
        const lineColor = (overlay as any).styles?.line?.color || '#ef4444';
        const lineSize = (overlay as any).styles?.line?.size || 2;
        const lineStyle = (overlay as any).styles?.line?.style || 'solid';
        const styleObj = { color: lineColor, size: lineSize, style: lineStyle };
        
        const figures: any[] = [
          {
            type: 'line',
            attrs: {
              coordinates: [
                { x: x1, y: y1 },
                { x: x2, y: y2 }
              ]
            },
            style: styleObj
          }
        ];

        if (coordinates.length === 2) {
          const angle = Math.atan2(y2 - y1, x2 - x1);
          const headLength = Math.max(10, lineSize * 4);
          
          figures.push(
            {
              type: 'line',
              attrs: {
                coordinates: [
                  { x: x2, y: y2 },
                  {
                    x: x2 - headLength * Math.cos(angle - Math.PI / 6),
                    y: y2 - headLength * Math.sin(angle - Math.PI / 6)
                  }
                ]
              },
              style: styleObj
            },
            {
              type: 'line',
              attrs: {
                coordinates: [
                  { x: x2, y: y2 },
                  {
                    x: x2 - headLength * Math.cos(angle + Math.PI / 6),
                    y: y2 - headLength * Math.sin(angle + Math.PI / 6)
                  }
                ]
              },
              style: styleObj
            }
          );
        }
        return figures;
      }
      return [];
    }
  });

  // Rectangle Overlay
  registerOverlay({
    name: 'rectangle',
    totalStep: 3,
    needDefaultPointFigure: true,
    needDefaultXAxisFigure: true,
    needDefaultYAxisFigure: true,
    createPointFigures: ({ coordinates, overlay }) => {
      if (coordinates.length > 0) {
        const x1 = coordinates[0].x;
        const y1 = coordinates[0].y;
        const x2 = coordinates[1]?.x ?? x1;
        const y2 = coordinates[1]?.y ?? y1;
        const lineColor = (overlay as any).styles?.line?.color || '#ef4444';
        const lineSize = (overlay as any).styles?.line?.size || 1.5;
        const fillColor = (overlay as any).styles?.polygon?.color || 'rgba(239, 68, 68, 0.15)';
        
        return [
          {
            type: 'polygon',
            attrs: {
              coordinates: [
                { x: x1, y: y1 },
                { x: x2, y: y1 },
                { x: x2, y: y2 },
                { x: x1, y: y2 }
              ]
            },
            style: {
              style: 'stroke_fill',
              color: fillColor,
              borderColor: lineColor,
              borderSize: lineSize
            }
          }
        ];
      }
      return [];
    }
  });
  // Barrier Overlay
  registerOverlay({
    name: 'barrier',
    totalStep: 2,
    needDefaultPointFigure: false,
    needDefaultXAxisFigure: false,
    needDefaultYAxisFigure: true,
    createPointFigures: ({ coordinates, bounding, precision, overlay }) => {
      if (coordinates.length === 0 || !overlay.points[0]) return [];
      const { y } = coordinates[0];
      const maxWidth = Math.max(80, bounding?.width || 300);
      const maxHeight = Math.max(60, bounding?.height || 200);
      const clampedY = Math.max(12, Math.min(maxHeight - 12, y));
      const labelY = clampedY < 26 ? clampedY + 15 : clampedY - 8;
      const price = overlay.points[0].value ?? 0;
      const decimals = precision?.price ?? 2;
      const extendData = (overlay as any).extendData || {};
      const isEditable = Boolean(extendData.editable);
      const isDragging = Boolean(extendData.dragging);
      const offsetLabel = typeof extendData.offsetLabel === 'string' && extendData.offsetLabel
        ? ` (${extendData.offsetLabel})`
        : '';

      const figures: any[] = [
        {
          type: 'line',
          attrs: {
            coordinates: [
              { x: 0, y },
              { x: maxWidth, y }
            ]
          },
          style: {
            color: isDragging ? '#fbbf24' : '#f59e0b',
            size: isDragging ? 2.5 : 2,
            style: 'dashed',
            dashedValue: [4, 4]
          }
        },
        {
          type: 'text',
          attrs: {
            x: 10,
            y: labelY,
            text: `BARRIER: ${price.toFixed(decimals)}${offsetLabel}`
          },
          style: {
            color: isDragging ? '#fde68a' : '#f59e0b',
            size: 10,
            weight: 'bold',
            family: 'monospace'
          }
        }
      ];

      if (isEditable) {
        const handleW = 86;
        const handleH = 18;
        const handleX = Math.max(160, maxWidth - handleW - 10);
        const handleY = Math.max(4, Math.min(maxHeight - handleH - 4, y - handleH / 2));
        figures.push(
          {
            type: 'rect',
            attrs: {
              x: handleX,
              y: handleY,
              width: handleW,
              height: handleH,
              r: 6
            },
            style: {
              style: 'stroke_fill',
              color: isDragging ? 'rgba(245, 158, 11, 0.95)' : 'rgba(17, 23, 34, 0.9)',
              borderColor: '#f59e0b',
              borderSize: 1
            }
          },
          {
            type: 'text',
            attrs: {
              x: handleX + handleW / 2,
              y: handleY + handleH / 2,
              text: isDragging ? 'MOVING...' : '↕ DRAG LINE',
              align: 'center',
              baseline: 'middle'
            },
            style: {
              color: isDragging ? '#090d14' : '#fbbf24',
              size: 9,
              weight: 'bold',
              family: 'monospace'
            }
          }
        );
      }

      return figures;
    }
  });

  // Trade Line Overlay
  registerOverlay({
    name: 'tradeLine',
    totalStep: 2,
    needDefaultPointFigure: false,
    needDefaultXAxisFigure: false,
    needDefaultYAxisFigure: false,
    createPointFigures: ({ coordinates, bounding, precision, overlay }) => {
      if (coordinates.length === 0 || !overlay.points[0]) return [];
      const maxWidth = Math.max(80, bounding?.width || 300);
      const maxHeight = Math.max(60, bounding?.height || 200);
      const x1 = Math.max(4, Math.min(maxWidth - 20, coordinates[0].x));
      const y = coordinates[0].y;
      const price = overlay.points[0].value ?? 0;
      const profit = (overlay.points[0] as any).profit ?? 0;
      const type = (overlay.points[0] as any).type ?? 'TRADE';
      const duration = (overlay.points[0] as any).duration ?? 30;
      const decimals = precision?.price ?? 2;

      let x2 = coordinates[1]?.x;
      if (!x2 || x2 <= x1) {
        // Project upcoming candle end position based on trade duration
        const estimatedOffset = Math.max(36, Math.min(maxWidth - x1, duration * 3));
        x2 = Math.min(maxWidth - 6, x1 + estimatedOffset);
      } else {
        x2 = Math.max(x1 + 12, Math.min(maxWidth - 6, x2));
      }

      // Transparent line colors (soft green for profit/call, soft red for loss/put)
      const lineColor = profit >= 0 ? 'rgba(34, 197, 94, 0.65)' : 'rgba(239, 68, 68, 0.65)';
      const textColor = profit >= 0 ? '#4ade80' : '#f87171';
      const dotColor = profit >= 0 ? '#22c55e' : '#ef4444';

      const clampedLabelX = Math.max(8, Math.min(maxWidth - 135, x1 + 6));
      const clampedLabelY = Math.max(16, Math.min(maxHeight - 10, y < 24 ? y + 15 : y - 10));

      return [
        // Execution line from present candle to upcoming expiry candle
        {
          type: 'line',
          attrs: {
            coordinates: [
              { x: x1, y: y },
              { x: x2, y: y }
            ]
          },
          style: {
            color: lineColor,
            size: 2,
            style: 'dashed',
            dashedValue: [4, 4]
          }
        },
        // Execution entry candle dot marker
        {
          type: 'circle',
          attrs: {
            x: x1,
            y: y,
            r: 4
          },
          style: {
            style: 'fill',
            color: dotColor
          }
        },
        // Target expiry candle dot marker
        {
          type: 'circle',
          attrs: {
            x: x2,
            y: y,
            r: 4
          },
          style: {
            style: 'stroke',
            color: dotColor,
            size: 2
          }
        },
        // Floating label with execution details
        {
          type: 'text',
          attrs: {
            x: clampedLabelX,
            y: clampedLabelY,
            text: `${type.toUpperCase()} @ ${price.toFixed(decimals)}`
          },
          style: {
            color: textColor,
            size: 10,
            weight: 'bold',
            family: 'monospace'
          }
        }
      ];
    }
  });

  // Circle Overlay
  registerOverlay({
    name: 'circle',
    totalStep: 3,
    needDefaultPointFigure: true,
    needDefaultXAxisFigure: true,
    needDefaultYAxisFigure: true,
    createPointFigures: ({ coordinates, overlay }) => {
      if (coordinates.length > 0) {
        const p1 = coordinates[0];
        const p2 = coordinates[1] ?? p1;
        const radius = Math.max(0, Math.sqrt(Math.pow(p2.x - p1.x, 2) + Math.pow(p2.y - p1.y, 2)));
        const lineColor = (overlay as any).styles?.line?.color || '#ef4444';
        const lineSize = (overlay as any).styles?.line?.size || 1.5;
        const fillColor = (overlay as any).styles?.polygon?.color || 'rgba(239, 68, 68, 0.12)';
        return [
          {
            type: 'circle',
            attrs: {
              x: p1.x,
              y: p1.y,
              r: radius
            },
            style: {
              style: 'stroke_fill',
              color: fillColor,
              borderColor: lineColor,
              borderSize: lineSize
            }
          }
        ];
      }
      return [];
    }
  });

  // Triangle Overlay
  registerOverlay({
    name: 'triangle',
    totalStep: 4,
    needDefaultPointFigure: true,
    needDefaultXAxisFigure: true,
    needDefaultYAxisFigure: true,
    createPointFigures: ({ coordinates, overlay }) => {
      if (coordinates.length > 0) {
        const p1 = coordinates[0];
        const p2 = coordinates[1] ?? p1;
        const p3 = coordinates[2] ?? p2;
        const lineColor = (overlay as any).styles?.line?.color || '#ef4444';
        const lineSize = (overlay as any).styles?.line?.size || 1.5;
        const fillColor = (overlay as any).styles?.polygon?.color || 'rgba(239, 68, 68, 0.12)';
        return [
          {
            type: 'polygon',
            attrs: {
              coordinates: [p1, p2, p3]
            },
            style: {
              style: 'stroke_fill',
              color: fillColor,
              borderColor: lineColor,
              borderSize: lineSize
            }
          }
        ];
      }
      return [];
    }
  });

  // Text / Annotation Overlay
  registerOverlay({
    name: 'text',
    totalStep: 2,
    needDefaultPointFigure: true,
    needDefaultXAxisFigure: true,
    needDefaultYAxisFigure: true,
    createPointFigures: ({ coordinates, bounding, overlay }) => {
      if (coordinates.length > 0) {
        const { x, y } = coordinates[0];
        const maxWidth = Math.max(80, bounding?.width || 300);
        const maxHeight = Math.max(60, bounding?.height || 200);
        const clampedX = Math.max(8, Math.min(maxWidth - 96, x));
        const clampedY = Math.max(18, Math.min(maxHeight - 8, y));
        const text = (overlay as any).styles?.text?.content || (overlay as any).extendData || (overlay as any).label || 'Text Note';
        const textColor = (overlay as any).styles?.text?.color || (overlay as any).styles?.line?.color || '#ffffff';
        const textSize = (overlay as any).styles?.text?.size || 12;
        return [
          {
            type: 'text',
            attrs: {
              x: clampedX,
              y: clampedY,
              text: text,
              align: 'left',
              baseline: 'bottom'
            },
            style: {
              color: textColor,
              size: textSize,
              family: 'sans-serif',
              weight: 'bold'
            }
          }
        ];
      }
      return [];
    }
  });

  // Fibonacci Arc Overlay
  registerOverlay({
    name: 'arc',
    totalStep: 3,
    needDefaultPointFigure: true,
    needDefaultXAxisFigure: true,
    needDefaultYAxisFigure: true,
    createPointFigures: ({ coordinates }) => {
      if (coordinates.length > 1) {
        const p1 = coordinates[0];
        const p2 = coordinates[1];
        const radius = Math.max(0, Math.sqrt(Math.pow(p2.x - p1.x, 2) + Math.pow(p2.y - p1.y, 2)));
        const ratios = [0.236, 0.382, 0.5, 0.618, 0.786, 1.0];
        const colors = ['#3b82f6', '#22c55e', '#eab308', '#a855f7', '#ef4444', '#38bdf8'];
        
        const figures: any[] = [];
        
        // Draw connecting line
        figures.push({
          type: 'line',
          attrs: {
            coordinates: [p1, p2]
          },
          style: {
            color: 'rgba(255, 255, 255, 0.2)',
            style: 'dashed',
            dashedValue: [2, 2]
          }
        });

        // Draw multiple circles at Fibonacci ratios
        ratios.forEach((ratio, idx) => {
          figures.push({
            type: 'circle',
            attrs: {
              x: p1.x,
              y: p1.y,
              r: Math.max(0, radius * ratio)
            },
            style: {
              style: 'stroke',
              color: colors[idx % colors.length]
            }
          });
        });
        
        return figures;
      }
      return [];
    }
  });

  // Colourful Fibonacci Retracement Overlay
  registerOverlay({
    name: 'fibonacci',
    totalStep: 3,
    needDefaultPointFigure: true,
    needDefaultXAxisFigure: true,
    needDefaultYAxisFigure: true,
    createPointFigures: ({ coordinates, bounding }) => {
      if (coordinates.length > 1) {
        const p1 = coordinates[0];
        const p2 = coordinates[1];
        const yDiff = p2.y - p1.y;
        const maxWidth = Math.max(80, bounding?.width || 300);
        const maxHeight = Math.max(60, bounding?.height || 200);
        
        const levels = [
          { ratio: 0, label: '0.000', color: '#ef4444' },
          { ratio: 0.236, label: '0.236', color: '#f97316' },
          { ratio: 0.382, label: '0.382', color: '#eab308' },
          { ratio: 0.5, label: '0.500', color: '#22c55e' },
          { ratio: 0.618, label: '0.618', color: '#06b6d4' },
          { ratio: 0.786, label: '0.786', color: '#3b82f6' },
          { ratio: 1.0, label: '1.000', color: '#a855f7' }
        ];
        
        const figures: any[] = [];
        
        // Connecting diagonal trendline
        figures.push({
          type: 'line',
          attrs: {
            coordinates: [p1, p2]
          },
          style: {
            color: 'rgba(255, 255, 255, 0.3)',
            style: 'dashed',
            dashedValue: [2, 2]
          }
        });

        levels.forEach(level => {
          const y = p1.y + yDiff * level.ratio;
          const labelY = Math.max(12, Math.min(maxHeight - 6, y < 18 ? y + 12 : y - 4));
          figures.push(
            {
              type: 'line',
              attrs: {
                coordinates: [
                  { x: 0, y },
                  { x: maxWidth, y }
                ]
              },
              style: {
                color: level.color,
                size: 1
              }
            },
            {
              type: 'text',
              attrs: {
                x: Math.max(8, Math.min(maxWidth - 110, 10)),
                y: labelY,
                text: `${level.label} (${(level.ratio * 100).toFixed(1)}%)`
              },
              style: {
                color: level.color,
                size: 10,
                weight: 'bold',
                family: 'monospace'
              }
            }
          );
        });
        
        return figures;
      }
      return [];
    }
  });

  // Freehand Brush Overlay
  registerOverlay({
    name: 'brush',
    totalStep: 2,
    needDefaultPointFigure: false,
    needDefaultXAxisFigure: false,
    needDefaultYAxisFigure: false,
    createPointFigures: ({ coordinates, overlay }) => {
      const color = (overlay as any).styles?.line?.color || '#ef4444';
      const size = (overlay as any).styles?.line?.size || 2;
      if (coordinates.length > 1) {
        return [
          {
            type: 'line',
            attrs: {
              coordinates: coordinates
            },
            style: {
              color,
              size
            }
          }
        ];
      }
      if (coordinates.length === 1) {
        return [
          {
            type: 'circle',
            attrs: {
              x: coordinates[0].x,
              y: coordinates[0].y,
              r: Math.max(1.5, size / 2)
            },
            style: {
              style: 'fill',
              color
            }
          }
        ];
      }
      return [];
    }
  });

  // Highlighter Overlay
  registerOverlay({
    name: 'highlighter',
    totalStep: 2,
    needDefaultPointFigure: false,
    needDefaultXAxisFigure: false,
    needDefaultYAxisFigure: false,
    createPointFigures: ({ coordinates, overlay }) => {
      const color = (overlay as any).styles?.line?.color || 'rgba(239, 68, 68, 0.35)';
      const size = (overlay as any).styles?.line?.size || 10;
      if (coordinates.length > 1) {
        return [
          {
            type: 'line',
            attrs: {
              coordinates: coordinates
            },
            style: {
              color,
              size
            }
          }
        ];
      }
      if (coordinates.length === 1) {
        return [
          {
            type: 'circle',
            attrs: {
              x: coordinates[0].x,
              y: coordinates[0].y,
              r: Math.max(3, size / 2)
            },
            style: {
              style: 'fill',
              color
            }
          }
        ];
      }
      return [];
    }
  });
};
