/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { MetricDefinition, DiagramConfig } from '../types';

export const ALL_METRICS: MetricDefinition[] = [
  {
    key: 'HeapAlloc',
    label: 'Heap Alloc (Live)',
    unit: 'bytes',
    description: 'Bytes of allocated heap objects currently in use.'
  },
  {
    key: 'TotalAlloc',
    label: 'Total Bytes Allocated',
    unit: 'bytes',
    description: 'Cumulative bytes allocated for heap objects (never decreases).'
  },
  {
    key: 'Sys',
    label: 'Virtual Memory (Sys)',
    unit: 'bytes',
    description: 'Total bytes of memory obtained from the OS.'
  },
  {
    key: 'HeapSys',
    label: 'Heap Virtual Memory',
    unit: 'bytes',
    description: 'Bytes of heap memory obtained from the OS.'
  },
  {
    key: 'HeapIdle',
    label: 'Heap Idle Memory',
    unit: 'bytes',
    description: 'Bytes in idle spans (unused, can be returned to OS).'
  },
  {
    key: 'HeapInuse',
    label: 'Heap In-use Memory',
    unit: 'bytes',
    description: 'Bytes in in-use spans (allocated + uncompleted GC objects).'
  },
  {
    key: 'HeapReleased',
    label: 'Heap Memory Released',
    unit: 'bytes',
    description: 'Bytes of physical memory returned to OS from idle spans.'
  },
  {
    key: 'HeapObjects',
    label: 'Heap Objects Count',
    unit: 'number',
    description: 'Total number of live heap objects.'
  },
  {
    key: 'StackInuse',
    label: 'Stack In-use Memory',
    unit: 'bytes',
    description: 'Bytes of stack spans in-use.'
  },
  {
    key: 'MSpanInuse',
    label: 'MSpan In-use Memory',
    unit: 'bytes',
    description: 'Bytes of allocated mspan structures.'
  },
  {
    key: 'MCacheInuse',
    label: 'MCache In-use Memory',
    unit: 'bytes',
    description: 'Bytes of allocated mcache structures.'
  },
  {
    key: 'GCSys',
    label: 'GC Metadata Sys',
    unit: 'bytes',
    description: 'Bytes of memory obtained from the OS for garbage collection metadata.'
  },
  {
    key: 'NextGC',
    label: 'Next GC Trigger Target',
    unit: 'bytes',
    description: 'Target heap size for the next garbage collection cycle.'
  },
  {
    key: 'PauseNs',
    label: 'Last GC Pause Duration',
    unit: 'time_ns',
    description: 'Duration of the last stop-the-world garbage collection pause.'
  },
  {
    key: 'NumGC',
    label: 'GC Cycle Count',
    unit: 'number',
    description: 'Cumulative count of completed garbage collection cycles.'
  },
  {
    key: 'GCCPUFraction',
    label: 'GC CPU Fraction',
    unit: 'percentage',
    description: 'Fraction of total CPU time spent on garbage collection (0 to 100%).'
  },
  {
    key: 'NumGoroutine',
    label: 'Goroutine Count',
    unit: 'number',
    description: 'Number of active goroutines.'
  },
  {
    key: 'Mallocs',
    label: 'Mallocs Count',
    unit: 'number',
    description: 'Cumulative count of heap objects allocated.'
  },
  {
    key: 'Frees',
    label: 'Frees Count',
    unit: 'number',
    description: 'Cumulative count of heap objects freed.'
  }
];

export const getMetricByKey = (key: string): MetricDefinition | undefined => {
  return ALL_METRICS.find(m => m.key === key);
};

export const DEFAULT_DIAGRAMS: DiagramConfig[] = [
  {
    id: 'diag-heap',
    title: 'Heap Allocation & Limits',
    metrics: ['HeapAlloc', 'NextGC', 'HeapInuse'],
    chartType: 'area',
    colorTheme: 'blue',
    alertsEnabled: true,
    alertThreshold: 200 * 1024 * 1024, // 200 MB defaults
    alertComparison: 'greater'
  },
  {
    id: 'diag-pauses',
    title: 'Garbage Collection Pauses',
    metrics: ['PauseNs'],
    chartType: 'bar',
    colorTheme: 'rose',
    alertsEnabled: true,
    alertThreshold: 5 * 1000 * 1000, // 5ms (stored in ns, so 5,000,000)
    alertComparison: 'greater'
  },
  {
    id: 'diag-workload',
    title: 'Active Goroutines & Cycles',
    metrics: ['NumGoroutine', 'NumGC'],
    chartType: 'line',
    colorTheme: 'emerald',
    alertsEnabled: false
  },
  {
    id: 'diag-sys',
    title: 'OS Memory Overhead',
    metrics: ['Sys', 'HeapSys', 'StackInuse'],
    chartType: 'line',
    colorTheme: 'purple',
    alertsEnabled: false
  }
];

export function formatMetricValue(value: number, unit: string): string {
  if (value === undefined || isNaN(value)) return '0';

  switch (unit) {
    case 'bytes': {
      if (value === 0) return '0 B';
      const k = 1024;
      const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
      const i = Math.floor(Math.log(value) / Math.log(k));
      return parseFloat((value / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
    }
    case 'percentage': {
      // Input fraction is usually 0-1, so multiply by 100
      const pct = value <= 1 && value > 0 ? value * 100 : value;
      return `${pct.toFixed(3)}%`;
    }
    case 'time_ns': {
      if (value < 1000) return `${value.toFixed(0)} ns`;
      const ms = value / 1e6;
      if (ms >= 1000) {
        return `${(ms / 1000).toFixed(2)} s`;
      }
      return `${ms.toFixed(2)} ms`;
    }
    case 'time_ms': {
      if (value >= 1000) return `${(value / 1000).toFixed(2)} s`;
      return `${value.toFixed(1)} ms`;
    }
    case 'number':
    default: {
      if (value >= 1e6) return `${(value / 1e6).toFixed(1)}M`;
      if (value >= 1000) return `${(value / 1000).toFixed(1)}K`;
      return value.toLocaleString();
    }
  }
}
