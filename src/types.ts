/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface GoMemStats {
  timestamp: number; // ms since epoch
  HeapAlloc: number; // bytes
  TotalAlloc: number; // bytes
  Sys: number; // bytes
  Lookups: number;
  Mallocs: number;
  Frees: number;
  HeapSys: number; // bytes
  HeapIdle: number; // bytes
  HeapInuse: number; // bytes
  HeapReleased: number; // bytes
  HeapObjects: number;
  StackInuse: number; // bytes
  StackSys: number; // bytes
  MSpanInuse: number; // bytes
  MSpanSys: number; // bytes
  MCacheInuse: number; // bytes
  MCacheSys: number; // bytes
  BuckHashSys: number;
  GCSys: number; // bytes
  OtherSys: number; // bytes
  NextGC: number; // bytes
  LastGC: number; // unix ns timestamp
  PauseNs: number; // last GC pause duration in ns
  NumGC: number;
  NumForcedGC: number;
  GCCPUFraction: number; // float 0-1
  NumGoroutine: number;
}

export type MetricKey = keyof GoMemStats;

export interface MetricDefinition {
  key: MetricKey;
  label: string;
  unit: 'bytes' | 'number' | 'percentage' | 'time_ns' | 'time_ms';
  description: string;
}

export interface DiagramConfig {
  id: string;
  title: string;
  metrics: MetricKey[]; // Metric keys to plot in this diagram
  chartType: 'line' | 'area' | 'bar';
  colorTheme: 'blue' | 'emerald' | 'rose' | 'amber' | 'purple' | 'cyan';
  alertsEnabled: boolean;
  alertThreshold?: number; // threshold value (in raw units)
  alertComparison?: 'greater' | 'less';
}

export interface ConnectionState {
  type: 'simulator' | 'sse' | 'polling';
  sessionID: string;
  endpointUrl?: string; // For polling physical Go services
  isConnected: boolean;
  statusMessage: string;
}

export interface AlertLog {
  id: string;
  timestamp: number;
  diagramTitle: string;
  metricLabel: string;
  value: number;
  threshold: number;
  message: string;
}
