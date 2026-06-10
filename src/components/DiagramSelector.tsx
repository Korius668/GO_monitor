/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { DiagramConfig, MetricKey } from '../types';
import { ALL_METRICS } from '../utils/metricsData';
import { Plus, Check, Settings, Trash2, Sliders, ChevronDown, ChevronUp, BellRing } from 'lucide-react';

interface DiagramSelectorProps {
  configs: DiagramConfig[];
  onAdd: (config: DiagramConfig) => void;
  onUpdate: (config: DiagramConfig) => void;
  onDelete: (id: string) => void;
  onReset: () => void;
}

export const DiagramSelector: React.FC<DiagramSelectorProps> = ({
  configs,
  onAdd,
  onUpdate,
  onDelete,
  onReset
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  // New/Edit Temp Form State
  const [title, setTitle] = useState('');
  const [selectedMetrics, setSelectedMetrics] = useState<MetricKey[]>([]);
  const [chartType, setChartType] = useState<'line' | 'area' | 'bar'>('line');
  const [colorTheme, setColorTheme] = useState<'blue' | 'emerald' | 'rose' | 'amber' | 'purple' | 'cyan'>('blue');
  const [alertsEnabled, setAlertsEnabled] = useState(false);
  const [alertThreshold, setAlertThreshold] = useState<number>(100);
  const [alertComparison, setAlertComparison] = useState<'greater' | 'less'>('greater');

  const startAddNew = () => {
    setEditingId('NEW_FORM');
    setTitle('My Metric Chart');
    setSelectedMetrics(['HeapAlloc']);
    setChartType('line');
    setColorTheme('blue');
    setAlertsEnabled(false);
    setAlertThreshold(50 * 1024 * 1024); // 50MB
    setAlertComparison('greater');
  };

  const startEdit = (diag: DiagramConfig) => {
    setEditingId(diag.id);
    setTitle(diag.title);
    setSelectedMetrics([...diag.metrics]);
    setChartType(diag.chartType);
    setColorTheme(diag.colorTheme);
    setAlertsEnabled(diag.alertsEnabled);
    setAlertThreshold(diag.alertThreshold || 50 * 1024 * 1024);
    setAlertComparison(diag.alertComparison || 'greater');
  };

  const toggleMetric = (key: MetricKey) => {
    if (selectedMetrics.includes(key)) {
      setSelectedMetrics(selectedMetrics.filter(m => m !== key));
    } else {
      setSelectedMetrics([...selectedMetrics, key]);
    }
  };

  const handleSave = () => {
    if (!title.trim() || selectedMetrics.length === 0) return;

    const baseConfig: Omit<DiagramConfig, 'id'> = {
      title,
      metrics: selectedMetrics,
      chartType,
      colorTheme,
      alertsEnabled,
      alertThreshold: alertsEnabled ? Number(alertThreshold) : undefined,
      alertComparison: alertsEnabled ? alertComparison : undefined
    };

    if (editingId === 'NEW_FORM') {
      onAdd({
        ...baseConfig,
        id: `config-${Date.now()}`
      });
    } else if (editingId) {
      onUpdate({
        ...baseConfig,
        id: editingId
      });
    }

    setEditingId(null);
  };

  return (
    <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
      {/* Header Toggle */}
      <div className="flex items-center justify-between">
        <button
          onClick={() => setIsOpen(!isOpen)}
          className="flex items-center gap-2 cursor-pointer text-gray-800 hover:text-gray-900"
        >
          <Sliders className="h-4.5 w-4.5 text-indigo-500" />
          <span className="text-sm font-semibold">Diagram Layout Designer</span>
          {isOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </button>

        <div className="flex items-center gap-2">
          <button
            onClick={startAddNew}
            className="flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-indigo-700 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Add Diagram</span>
          </button>
          <button
            onClick={onReset}
            className="rounded-lg border border-gray-200 bg-gray-50 px-3 py-1.5 text-xs font-semibold text-gray-600 hover:bg-gray-100 cursor-pointer"
          >
            Reset Default Layout
          </button>
        </div>
      </div>

      {isOpen && (
        <div className="mt-5 border-t border-gray-100 pt-4">
          {/* Active Diagrams Inventory List */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 md:grid-cols-4">
            {configs.map(d => (
              <div
                key={d.id}
                className="flex items-center justify-between rounded-xl border border-gray-200 bg-gray-50/50 px-3.5 py-3 transition-colors hover:bg-gray-50"
              >
                <div className="min-w-0 pr-2">
                  <span className="block truncate text-xs font-semibold text-gray-800">{d.title}</span>
                  <span className="block text-[10px] text-gray-400 font-mono truncate">
                    {d.metrics.join(' • ')}
                  </span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    onClick={() => startEdit(d)}
                    className="p-1 text-gray-400 hover:text-gray-600 rounded-lg bg-white border border-gray-200 shadow-sm"
                    title="Edit diagram config"
                  >
                    <Settings className="h-3.5 w-3.5" />
                  </button>
                  <button
                    onClick={() => onDelete(d.id)}
                    className="p-1 text-gray-400 hover:text-rose-600 rounded-lg bg-white border border-gray-200 shadow-sm"
                    title="Remove diagram"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Settings Canvas Modal / Expandable Box */}
          {editingId && (
            <div className="mt-5 rounded-xl border border-indigo-100 bg-indigo-50/20 p-5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-indigo-900 mb-4">
                {editingId === 'NEW_FORM' ? '🛠️ Create Custom Diagram' : '⚒️ Edit Diagram Layout Configuration'}
              </h3>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {/* Visual Settings Form */}
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1.5">Diagram Title</label>
                    <input
                      type="text"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="e.g. Heap Memory Profile"
                      className="w-full rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs text-gray-800 focus:border-indigo-500 focus:outline-none"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-gray-600 mb-1.5">Chart Style</label>
                      <select
                        value={chartType}
                        onChange={(e: any) => setChartType(e.target.value)}
                        className="w-full rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs text-gray-800 focus:border-indigo-500 focus:outline-none"
                      >
                        <option value="line">Line Chart</option>
                        <option value="area">Area Chart</option>
                        <option value="bar">Bar Chart</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-gray-600 mb-1.5">Color Palette</label>
                      <select
                        value={colorTheme}
                        onChange={(e: any) => setColorTheme(e.target.value)}
                        className="w-full rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs text-gray-800 focus:border-indigo-500 focus:outline-none"
                      >
                        <option value="blue">Electric Blue</option>
                        <option value="emerald">Forest Emerald</option>
                        <option value="rose">Soft Rose</option>
                        <option value="amber">Warm Amber</option>
                        <option value="purple">Royal Purple</option>
                        <option value="cyan">Neon Cyan</option>
                      </select>
                    </div>
                  </div>

                  {/* Warning Alerts Rule Setup */}
                  <div className="border-t border-gray-100 pt-3">
                    <label className="flex items-center gap-2 cursor-pointer mb-2">
                      <input
                        type="checkbox"
                        checked={alertsEnabled}
                        onChange={(e) => setAlertsEnabled(e.target.checked)}
                        className="rounded border-gray-300 text-indigo-600"
                      />
                      <span className="text-xs font-semibold text-gray-700 flex items-center gap-1">
                        <BellRing className="h-3.5 w-3.5 text-yellow-500" />
                        Enable Limit Alert Boundaries
                      </span>
                    </label>

                    {alertsEnabled && (
                      <div className="grid grid-cols-2 gap-3 pl-5">
                        <div>
                          <label className="block text-[10px] font-semibold text-gray-500 mb-1">Trigger limit</label>
                          <select
                            value={alertComparison}
                            onChange={(e: any) => setAlertComparison(e.target.value)}
                            className="w-full rounded-lg border border-gray-200 bg-white px-2 py-1 text-xs focus:border-indigo-500 focus:outline-none"
                          >
                            <option value="greater">Greater than (&gt;)</option>
                            <option value="less">Less than (&lt;)</option>
                          </select>
                        </div>

                        <div>
                          <label className="block text-[10px] font-semibold text-gray-500 mb-1">Threshold (raw value)</label>
                          <input
                            type="number"
                            value={alertThreshold}
                            onChange={(e) => setAlertThreshold(Number(e.target.value))}
                            placeholder="e.g. 104857600 (100MB)"
                            className="w-full rounded-lg border border-gray-200 bg-white px-2.5 py-1 text-xs focus:border-indigo-500 focus:outline-none font-mono"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Metrics selection checklists */}
                <div className="flex flex-col">
                  <label className="block text-xs font-semibold text-gray-600 mb-1.5">Select Exported Metrics to Overlay</label>
                  <div className="flex-1 overflow-y-auto max-h-56 rounded-lg border border-gray-200 bg-white p-2.5 space-y-1">
                    {ALL_METRICS.map(m => {
                      const selected = selectedMetrics.includes(m.key);
                      return (
                        <button
                          key={m.key}
                          type="button"
                          onClick={() => toggleMetric(m.key)}
                          className={`flex w-full items-start gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors cursor-pointer ${
                            selected ? 'bg-indigo-50 text-indigo-900 font-medium' : 'hover:bg-gray-50 text-gray-600'
                          }`}
                        >
                          <div className={`mt-0.5 flex h-3.5 w-3.5 items-center justify-center rounded border ${
                            selected ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-gray-300 bg-white'
                          }`}>
                            {selected && <Check className="h-2.5 w-2.5 stroke-[3]" />}
                          </div>
                          <div className="min-w-0">
                            <span className="block text-[11px] leading-tight text-gray-900 font-semibold">{m.label}</span>
                            <span className="block text-[9px] text-gray-400 font-sans tracking-wide leading-normal overflow-hidden text-ellipsis line-clamp-1 mt-0.5">
                              {m.description}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Action buttons */}
              <div className="mt-5 flex items-center justify-end gap-2 border-t border-indigo-100 pt-3">
                <button
                  type="button"
                  onClick={() => setEditingId(null)}
                  className="rounded-lg border border-gray-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-gray-600 hover:bg-gray-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSave}
                  disabled={!title.trim() || selectedMetrics.length === 0}
                  className="rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
                >
                  Save Configuration
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
