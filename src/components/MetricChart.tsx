/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useRef, useState, useEffect } from 'react';
import { GoMemStats, DiagramConfig, MetricDefinition } from '../types';
import { getMetricByKey, formatMetricValue } from '../utils/metricsData';
import { AlertCircle } from 'lucide-react';

interface MetricChartProps {
  config: DiagramConfig;
  data: GoMemStats[];
}

export const MetricChart: React.FC<MetricChartProps> = ({ config, data }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [dimensions, setDimensions] = useState({ width: 500, height: 260 });
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const [hoverPosition, setHoverPosition] = useState({ x: 0, y: 0 });

  // Use ResizeObserver for precise responsive sizes
  useEffect(() => {
    if (!containerRef.current) return;
    const observer = new ResizeObserver((entries) => {
      if (!entries || entries.length === 0) return;
      const { width, height } = entries[0].contentRect;
      // Subtract margins or paddings
      setDimensions({
        width: Math.max(width, 100),
        height: Math.max(height || 260, 100)
      });
    });
    observer.observe(containerRef.current);
    return () => observer.disconnect();
  }, []);

  const margins = { top: 20, right: 20, bottom: 30, left: 65 };
  const chartWidth = dimensions.width - margins.left - margins.right;
  const chartHeight = dimensions.height - margins.top - margins.bottom;

  // Find metrics details
  const activeMetrics = config.metrics
    .map(key => getMetricByKey(key))
    .filter((m): m is MetricDefinition => !!m);

  if (activeMetrics.length === 0) {
    return (
      <div className="flex h-64 items-center justify-center rounded-xl bg-gray-50 text-sm text-gray-400">
        No selected metrics. Click edit to choose metrics for this diagram.
      </div>
    );
  }

  // Determine global Y-axis scale based on all active metrics in the history
  let yMin = 0;
  let yMax = 100; // default range

  if (data.length > 0) {
    const allValues: number[] = [];
    data.forEach(d => {
      activeMetrics.forEach(m => {
        const val = Number(d[m.key]);
        if (!isNaN(val)) allValues.push(val);
      });
    });

    if (config.alertsEnabled && config.alertThreshold !== undefined) {
      allValues.push(config.alertThreshold);
    }

    if (allValues.length > 0) {
      const maxVal = Math.max(...allValues);
      const minVal = Math.min(...allValues);
      yMax = maxVal * 1.15; // 15% padding at top
      // If it's not starting near 0 and range is massive, pad bottom. Otherwise bottom is 0.
      yMin = minVal > 0 && minVal / maxVal > 0.6 ? minVal * 0.95 : 0;
      if (yMax === yMin) {
        yMax += 10;
        yMin = Math.max(0, yMin - 10);
      }
    }
  }

  // Coordinates converters
  const getX = (index: number) => {
    if (data.length <= 1) return margins.left + chartWidth / 2;
    return margins.left + (index / (data.length - 1)) * chartWidth;
  };

  const getY = (val: number) => {
    const scale = yMax - yMin;
    const boundedVal = Math.max(yMin, Math.min(yMax, val));
    return margins.top + chartHeight - ((boundedVal - yMin) / scale) * chartHeight;
  };

  // Color schemes maps
  const colorMap = {
    blue: {
      primary: '#3b82f6',
      secondary: '#60a5fa',
      gradientStart: 'rgba(59, 130, 246, 0.25)',
      gradientStop: 'rgba(59, 130, 246, 0.00)',
      border: 'border-blue-500',
      text: 'text-blue-600',
      bgLight: 'bg-blue-50'
    },
    emerald: {
      primary: '#10b981',
      secondary: '#34d399',
      gradientStart: 'rgba(16, 185, 129, 0.25)',
      gradientStop: 'rgba(16, 185, 129, 0.00)',
      border: 'border-emerald-500',
      text: 'text-emerald-600',
      bgLight: 'bg-emerald-50'
    },
    rose: {
      primary: '#f43f5e',
      secondary: '#fb7185',
      gradientStart: 'rgba(244, 63, 94, 0.25)',
      gradientStop: 'rgba(244, 63, 94, 0.00)',
      border: 'border-rose-500',
      text: 'text-rose-600',
      bgLight: 'bg-rose-50'
    },
    amber: {
      primary: '#f59e0b',
      secondary: '#fbbf24',
      gradientStart: 'rgba(245, 158, 11, 0.25)',
      gradientStop: 'rgba(245, 158, 11, 0.00)',
      border: 'border-amber-500',
      text: 'text-amber-600',
      bgLight: 'bg-amber-50'
    },
    purple: {
      primary: '#8b5cf6',
      secondary: '#a78bfa',
      gradientStart: 'rgba(139, 92, 246, 0.25)',
      gradientStop: 'rgba(139, 92, 246, 0.00)',
      border: 'border-purple-500',
      text: 'text-purple-600',
      bgLight: 'bg-purple-50'
    },
    cyan: {
      primary: '#06b6d4',
      secondary: '#22d3ee',
      gradientStart: 'rgba(6, 182, 212, 0.25)',
      gradientStop: 'rgba(6, 182, 212, 0.00)',
      border: 'border-cyan-500',
      text: 'text-cyan-600',
      bgLight: 'bg-cyan-50'
    }
  };

  const colors = colorMap[config.colorTheme] || colorMap.blue;

  // Compute SVG Paths
  const paths = activeMetrics.map((met, metIdx) => {
    if (data.length === 0) return { line: '', area: '', points: [] };

    const points = data.map((d, i) => {
      const val = Number(d[met.key]) || 0;
      return { x: getX(i), y: getY(val), val, rawDate: d.timestamp };
    });

    let linePath = `M ${points[0].x} ${points[0].y}`;
    for (let i = 1; i < points.length; i++) {
      linePath += ` L ${points[i].x} ${points[i].y}`;
    }

    let areaPath = `${linePath} L ${points[points.length - 1].x} ${margins.top + chartHeight} L ${points[0].x} ${margins.top + chartHeight} Z`;

    return { line: linePath, area: areaPath, points };
  });

  // Grid Lines calculations
  const yTicks = 4;
  const yTickValues = Array.from({ length: yTicks + 1 }).map((_, i) => {
    return yMin + (i / yTicks) * (yMax - yMin);
  });

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    if (data.length === 0 || !containerRef.current) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left - margins.left;

    // Find closest index in data series
    const step = chartWidth / (data.length - 1 || 1);
    const index = Math.max(0, Math.min(data.length - 1, Math.round(x / step)));

    setHoveredIndex(index);
    setHoverPosition({
      x: e.clientX - rect.left,
      y: e.clientY - rect.top
    });
  };

  const handleMouseLeave = () => {
    setHoveredIndex(null);
  };

  // Check if threshold is breached by the latest value
  const latestDataPoint = data[data.length - 1];
  const isThresholdBreached = !!(
    config.alertsEnabled &&
    config.alertThreshold !== undefined &&
    latestDataPoint &&
    activeMetrics.some(m => {
      const currentVal = Number(latestDataPoint[m.key]) || 0;
      return config.alertComparison === 'less'
        ? currentVal < (config.alertThreshold || 0)
        : currentVal > (config.alertThreshold || 0);
    })
  );

  return (
    <div
      ref={containerRef}
      id={`chart-${config.id}`}
      className={`relative flex flex-col justify-between rounded-xl border bg-white p-4 shadow-sm transition-all duration-300 ${
        isThresholdBreached ? 'border-rose-400 ring-2 ring-rose-50' : 'border-gray-200'
      }`}
    >
      {/* Header Info */}
      <div className="mb-2 flex items-center justify-between">
        <div>
          <h3 className="text-sm font-semibold text-gray-800">{config.title}</h3>
          <p className="max-h-5 overflow-hidden text-ellipsis text-xs text-gray-500">
            {activeMetrics.map(m => m.label).join(' • ')}
          </p>
        </div>

        {/* Current values overlay */}
        <div className="text-right">
          {latestDataPoint && (
            <div className="flex gap-2 text-xs font-mono font-medium justify-end">
              {activeMetrics.map((m, idx) => {
                const colorsArr = [colors.primary, '#8b5cf6', '#10b981', '#f59e0b'];
                return (
                  <span
                    key={m.key}
                    style={{ color: colorsArr[idx % colorsArr.length] }}
                    title={m.description}
                  >
                    {formatMetricValue(Number(latestDataPoint[m.key]), m.unit)}
                  </span>
                );
              })}
            </div>
          )}
          {isThresholdBreached && (
            <div className="mt-0.5 flex items-center gap-1 text-[10px] font-medium text-rose-500">
              <AlertCircle className="h-3 w-3" />
              <span>Limit Breached</span>
            </div>
          )}
        </div>
      </div>

      {/* Main Chart Stage */}
      <div className="relative flex-1">
        {data.length === 0 ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center p-4 text-center">
            <div className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse mb-2" />
            <span className="text-xs text-gray-400 font-medium">Waiting for incoming metrics stream...</span>
            <span className="text-[10px] text-gray-400 mt-1">Make sure simulated workloads are running, or Go agent is connected.</span>
          </div>
        ) : (
          <svg
            className="h-full w-full select-none"
            viewBox={`0 0 ${dimensions.width} ${dimensions.height}`}
            onMouseMove={handleMouseMove}
            onMouseLeave={handleMouseLeave}
          >
            <defs>
              <linearGradient id={`gradient-${config.id}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={colors.primary} stopOpacity={0.25} />
                <stop offset="100%" stopColor={colors.primary} stopOpacity={0.0} />
              </linearGradient>
            </defs>

            {/* Grid Lines & Y-Axis Labels */}
            {yTickValues.map((val, i) => {
              const y = getY(val);
              return (
                <g key={`grid-${i}`} className="opacity-40">
                  <line
                    x1={margins.left}
                    y1={y}
                    x2={margins.left + chartWidth}
                    y2={y}
                    stroke="#e5e7eb"
                    strokeWidth="1"
                    strokeDasharray={i === 0 ? '0' : '4 4'}
                  />
                  <text
                    x={margins.left - 8}
                    y={y + 3}
                    textAnchor="end"
                    className="fill-gray-400 text-[10px] font-mono"
                  >
                    {formatMetricValue(val, activeMetrics[0].unit)}
                  </text>
                </g>
              );
            })}

            {/* Custom Alert Threshold Line */}
            {config.alertsEnabled && config.alertThreshold !== undefined && (
              <g className="text-rose-500 opacity-70">
                <line
                  x1={margins.left}
                  y1={getY(config.alertThreshold)}
                  x2={margins.left + chartWidth}
                  y2={getY(config.alertThreshold)}
                  stroke="#ef4444"
                  strokeWidth="1.5"
                  strokeDasharray="5 3"
                />
                <text
                  x={margins.left + chartWidth - 6}
                  y={getY(config.alertThreshold) - 5}
                  textAnchor="end"
                  className="fill-rose-500 text-[9px] font-mono font-medium"
                >
                  Limit: {formatMetricValue(config.alertThreshold, activeMetrics[0].unit)}
                </text>
              </g>
            )}

            {/* Area & Line Plots */}
            {paths.map((p, pathIdx) => {
              const lineStroke = pathIdx === 0 ? colors.primary : pathIdx === 1 ? '#8b5cf6' : pathIdx === 2 ? '#10b981' : '#f59e0b';
              const fillGrad = pathIdx === 0 ? `url(#gradient-${config.id})` : 'none';

              return (
                <g key={`plot-${pathIdx}`}>
                  {config.chartType === 'area' && pathIdx === 0 && (
                    <path d={p.area} fill={fillGrad} />
                  )}

                  {config.chartType !== 'bar' && (
                    <path
                      d={p.line}
                      fill="none"
                      stroke={lineStroke}
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  )}

                  {/* Draw bar charts if selected */}
                  {config.chartType === 'bar' && (
                    <g>
                      {p.points.map((pt, ptIdx) => {
                        const barW = Math.max(2, (chartWidth / data.length) * 0.7);
                        return (
                          <rect
                            key={`bar-${ptIdx}`}
                            x={pt.x - barW / 2}
                            y={pt.y}
                            width={barW}
                            height={Math.max(0, margins.top + chartHeight - pt.y)}
                            fill={lineStroke}
                            opacity={hoveredIndex === ptIdx ? 1 : 0.8}
                            rx="1"
                          />
                        );
                      })}
                    </g>
                  )}
                </g>
              );
            })}

            {/* Interactive hover crosshair vertical block */}
            {hoveredIndex !== null && data.length > 0 && (
              <g>
                <line
                  x1={getX(hoveredIndex)}
                  y1={margins.top}
                  x2={getX(hoveredIndex)}
                  y2={margins.top + chartHeight}
                  stroke="#9ca3af"
                  strokeWidth="1"
                  strokeDasharray="2 2"
                />
                {/* Visual points locator dots */}
                {paths.map((p, idx) => {
                  const pt = p.points[hoveredIndex];
                  if (!pt) return null;
                  const color = idx === 0 ? colors.primary : idx === 1 ? '#8b5cf6' : idx === 2 ? '#10b981' : '#f59e0b';
                  return (
                    <circle
                      key={`dot-${idx}`}
                      cx={pt.x}
                      cy={pt.y}
                      r="4"
                      fill={color}
                      stroke="#ffffff"
                      strokeWidth="1.5"
                      className="shadow-sm"
                    />
                  );
                })}
              </g>
            )}
          </svg>
        )}
      </div>

      {/* Floating Dynamic Tooltip card inside dashboard */}
      {hoveredIndex !== null && data[hoveredIndex] && (
        <div
          className="absolute z-20 pointer-events-none rounded-lg border border-gray-100 bg-white p-2.5 shadow-lg max-w-[190px] text-xs font-sans text-gray-800 transition-all duration-75"
          style={{
            left: `${Math.min(hoverPosition.x + 12, dimensions.width - 200)}px`,
            top: `${Math.min(hoverPosition.y - 10, dimensions.height - 110)}px`
          }}
        >
          <div className="mb-1 border-b border-gray-100 pb-1 font-semibold text-gray-400 text-[10px]">
            {new Date(data[hoveredIndex].timestamp).toLocaleTimeString([], { hour12: false, fractionalSecondDigits: 3 as any })}
          </div>
          <div className="space-y-1">
            {activeMetrics.map((m, idx) => {
              const val = Number(data[hoveredIndex!][m.key]);
              const colorDot = idx === 0 ? colors.primary : idx === 1 ? '#8b5cf6' : idx === 2 ? '#10b981' : '#f59e0b';
              return (
                <div key={m.key} className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="h-1.5 w-1.5 rounded-full flex-shrink-0" style={{ backgroundColor: colorDot }} />
                    <span className="truncate text-gray-500 font-medium text-[10px]">{m.label}</span>
                  </div>
                  <span className="font-mono text-[10px] font-semibold text-gray-900 leading-none">
                    {formatMetricValue(val, m.unit)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
