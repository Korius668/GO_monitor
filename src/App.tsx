/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, useRef, useCallback } from 'react';
import { GoMemStats, DiagramConfig, ConnectionState, AlertLog } from './types';
import { DEFAULT_DIAGRAMS, getMetricByKey, formatMetricValue } from './utils/metricsData';
import { generateGoSnippet } from './utils/goSnippet';
import { MetricChart } from './components/MetricChart';
import { GCRuntimeSimulator } from './components/GCRuntimeSimulator';
import { DiagramSelector } from './components/DiagramSelector';
import { DiagnosticsPanel } from './components/DiagnosticsPanel';
import { motion } from 'motion/react';
import {
  Activity,
  Database,
  Cpu,
  Layers,
  Terminal,
  Copy,
  Check,
  RefreshCw,
  Bell,
  Trash2,
  FileCheck,
  ChevronRight,
  HelpCircle,
  Clock,
  ExternalLink
} from 'lucide-react';

export default function App() {
  // Generate random human-readable session ID
  const [sessionID] = useState(() => `godev-${Math.floor(1000 + Math.random() * 9000)}`);
  
  // Dashboard Configurations (with localStorage fallbacks)
  const [diagrams, setDiagrams] = useState<DiagramConfig[]>(() => {
    const saved = localStorage.getItem('go_gc_layout_configs');
    if (saved) {
      try { return JSON.parse(saved); } catch (e) { /* fallback */ }
    }
    return DEFAULT_DIAGRAMS;
  });

  // Saving diagram layouts to cache
  useEffect(() => {
    localStorage.setItem('go_gc_layout_configs', JSON.stringify(diagrams));
  }, [diagrams]);

  // Metric series
  const [metricsHistory, setMetricsHistory] = useState<GoMemStats[]>([]);
  
  // Connections setup
  const [connection, setConnection] = useState<ConnectionState>({
    type: 'simulator', // Simulator is ON by default for instant gratification
    sessionID,
    isConnected: true,
    statusMessage: 'Virtual Go Allocator Sandbox Connected'
  });

  // Polling Configurations
  const [pollingIntervalMs, setPollingIntervalMs] = useState(1000);
  const [pollingEndpoint, setPollingEndpoint] = useState('http://localhost:8080/debug/metrics');

  // Trigger Logging Alerts
  const [alerts, setAlerts] = useState<AlertLog[]>([]);

  // Snipper exporter variables
  const [snippetPort, setSnippetPort] = useState(8080);
  const [copiedPush, setCopiedPush] = useState(false);
  const [copiedPull, setCopiedPull] = useState(false);
  const [copiedCurl, setCopiedCurl] = useState(false);

  // Reference hooks to keep states stable in event callbacks
  const metricsHistoryRef = useRef<GoMemStats[]>([]);
  useEffect(() => {
    metricsHistoryRef.current = metricsHistory;
  }, [metricsHistory]);

  const diagramsRef = useRef<DiagramConfig[]>(diagrams);
  useEffect(() => {
    diagramsRef.current = diagrams;
  }, [diagrams]);

  // Recurse function to check threshold boundaries
  const testAlertRules = useCallback((stats: GoMemStats) => {
    const activeConfigs = diagramsRef.current;
    if (!activeConfigs || activeConfigs.length === 0) return;

    activeConfigs.forEach(config => {
      if (!config.alertsEnabled || config.alertThreshold === undefined || !config.metrics.length) return;

      config.metrics.forEach(metricKey => {
        const metricDef = getMetricByKey(metricKey);
        if (!metricDef) return;

        const val = Number(stats[metricKey]) || 0;
        const thresh = config.alertThreshold!;
        let triggered = false;

        if (config.alertComparison === 'less') {
          triggered = val < thresh;
        } else {
          triggered = val > thresh;
        }

        if (triggered) {
          // Guard against raising hundreds of alerts on every tick (throttle duplicate alerts)
          const latestAlerts = alerts;
          const duplicate = latestAlerts.length > 0 &&
            latestAlerts[0].diagramTitle === config.title &&
            latestAlerts[0].metricLabel === metricDef.label &&
            Date.now() - latestAlerts[0].timestamp < 4500; // 4.5 seconds throttle

          if (!duplicate) {
            const comparisonText = config.alertComparison === 'less' ? 'dropped below' : 'exceeded';
            const newAlert: AlertLog = {
              id: `alert-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
              timestamp: Date.now(),
              diagramTitle: config.title,
              metricLabel: metricDef.label,
              value: val,
              threshold: thresh,
              message: `Telemetry metric "${metricDef.label}" on chart "${config.title}" has ${comparisonText} warning threshold limit. Target value: ${formatMetricValue(val, metricDef.unit)} (Boundary: ${formatMetricValue(thresh, metricDef.unit)}).`
            };
            setAlerts(prev => [newAlert, ...prev].slice(0, 50)); // store 50 logs
          }
        }
      });
    });
  }, [alerts]);

  // Metric update callback
  const handleAddNewMetricPoint = useCallback((point: GoMemStats) => {
    setMetricsHistory(prev => {
      let nextArray = [...prev, point];
      if (nextArray.length > 150) {
        nextArray = nextArray.slice(-150);
      }
      return nextArray;
    });
    // Run limit checks on new metrics
    testAlertRules(point);
  }, [testAlertRules]);

  // Connection modes updater
  const handleToggleConnection = async (type: 'simulator' | 'sse' | 'polling') => {
    // Teardown previous states
    setMetricsHistory([]);
    setConnection(prev => ({
      ...prev,
      type,
      isConnected: false,
      statusMessage: 'Connecting...'
    }));
  };

  // 1. SSE event stream handler
  useEffect(() => {
    if (connection.type !== 'sse') return;

    let sse: EventSource | null = null;
    const connectSSE = () => {
      const sseUrl = `/api/stream?session=${sessionID}`;
      sse = new EventSource(sseUrl);

      sse.onopen = () => {
        setConnection(prev => ({
          ...prev,
          isConnected: true,
          statusMessage: `Active SSE Proxy Receiver listening on session: ${sessionID}`
        }));
      };

      sse.onmessage = (event) => {
        try {
          const parsed = JSON.parse(event.data);
          
          if (parsed.type === 'history') {
            setMetricsHistory(parsed.history || []);
          } else if (parsed && typeof parsed === 'object') {
            handleAddNewMetricPoint(parsed as GoMemStats);
          }
        } catch (e) {
          console.error("Failed to parse event metrics stream data:", e);
        }
      };

      sse.onerror = (err) => {
        console.error("SSE stream error occurred. Attempting reconnection...", err);
        setConnection(prev => ({
          ...prev,
          isConnected: false,
          statusMessage: 'Disconnection occurred. Waiting for Go client agent to push metrics...'
        }));
        if (sse) {
          sse.close();
        }
        // retry delay
        setTimeout(connectSSE, 3000);
      };
    };

    connectSSE();

    return () => {
      if (sse) {
        sse.close();
      }
    };
  }, [connection.type, sessionID, handleAddNewMetricPoint]);

  // 2. Direct Polling handler
  useEffect(() => {
    if (connection.type !== 'polling') return;

    setConnection(prev => ({
      ...prev,
      isConnected: true,
      statusMessage: `Polling stats from external URL target: ${pollingEndpoint}`
    }));

    let isSubscribed = true;
    const fetchLoop = async () => {
      if (!isSubscribed || connection.type !== 'polling') return;

      try {
        const response = await fetch(pollingEndpoint, {
          headers: { 'Accept': 'application/json' },
          credentials: 'omit'
        });

        if (!response.ok) {
          throw new Error(`HTTP Error Status ${response.status}`);
        }

        const stats: GoMemStats = await response.json();
        if (stats && stats.HeapAlloc !== undefined && isSubscribed) {
          stats.timestamp = stats.timestamp || Date.now();
          handleAddNewMetricPoint(stats);
        }
      } catch (err: any) {
        if (isSubscribed) {
          setConnection(prev => ({
            ...prev,
            statusMessage: `Connection to target failed: ${err.message || 'CORS block or Host offline'}`
          }));
        }
      }

      // recurse
      if (isSubscribed) {
        setTimeout(fetchLoop, pollingIntervalMs);
      }
    };

    fetchLoop();

    return () => {
      isSubscribed = false;
    };
  }, [connection.type, pollingEndpoint, pollingIntervalMs, handleAddNewMetricPoint]);

  // Diagram Operations
  const handleAddDiagram = (newDiag: DiagramConfig) => {
    setDiagrams([...diagrams, newDiag]);
  };

  const handleUpdateDiagram = (updatedDiag: DiagramConfig) => {
    setDiagrams(diagrams.map(d => d.id === updatedDiag.id ? updatedDiag : d));
  };

  const handleDeleteDiagram = (id: string) => {
    setDiagrams(diagrams.filter(d => d.id !== id));
  };

  const handleResetDiagrams = () => {
    setDiagrams(DEFAULT_DIAGRAMS);
  };

  const lastKnownStats = metricsHistory[metricsHistory.length - 1];

  // Dynamic code snippet variables
  const hostUrl = typeof window !== 'undefined' ? window.location.origin : 'https://ais-dev.run.app';
  const { pushCode, pullCode } = generateGoSnippet(sessionID, hostUrl, snippetPort);
  const curlCode = `curl -X POST "${hostUrl}/api/push?session=${sessionID}" \\
  -H "Content-Type: application/json" \\
  -d '{
    "HeapAlloc": 84120300,
    "NextGC": 160000000,
    "NumGC": 34,
    "PauseNs": 120500,
    "NumGoroutine": 45,
    "GCCPUFraction": 0.004
  }'`;

  const copyTextHelper = (text: string, setter: (val: boolean) => void) => {
    navigator.clipboard.writeText(text);
    setter(true);
    setTimeout(() => setter(false), 2000);
  };

  return (
    <div id="statviz-root" className="min-h-screen bg-gray-50/50 font-sans antialiased text-gray-800 pb-16">
      {/* Top Title brand and navigation header */}
      <header className="sticky top-0 z-50 border-b border-gray-100 bg-white/95 backdrop-blur-md px-6 py-4.5 shadow-sm">
        <div className="mx-auto max-w-7xl flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-tr from-indigo-600 to-semibold bg-indigo-500 text-white shadow-md">
              <Layers className="h-5.5 w-5.5 stroke-[2.25]" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-bold uppercase tracking-widest text-indigo-600 font-mono">GO VIS PRO</span>
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-ping" />
              </div>
              <h1 className="text-md font-bold text-gray-900 tracking-tight leading-none mt-0.5">Go Custom GC Stats Visualizer</h1>
            </div>
          </div>

          {/* Quick Metrics Cards */}
          {lastKnownStats && (
            <div className="hidden items-center gap-4 border-l border-gray-100 pl-4 md:flex">
              <div className="text-center">
                <span className="block text-[10px] font-semibold text-gray-400 uppercase">Heap Alloc</span>
                <span className="font-mono text-xs font-bold text-gray-800">
                  {formatMetricValue(lastKnownStats.HeapAlloc, 'bytes')}
                </span>
              </div>
              <div className="text-center">
                <span className="block text-[10px] font-semibold text-gray-400 uppercase">GC Cycles</span>
                <span className="font-mono text-xs font-bold text-gray-800">
                  {lastKnownStats.NumGC}
                </span>
              </div>
              <div className="text-center">
                <span className="block text-[10px] font-semibold text-gray-400 uppercase">GC Latency</span>
                <span className="font-mono text-xs font-bold text-rose-600">
                  {formatMetricValue(lastKnownStats.PauseNs, 'time_ns')}
                </span>
              </div>
              <div className="text-center">
                <span className="block text-[10px] font-semibold text-gray-400 uppercase">Goroutines</span>
                <span className="font-mono text-xs font-bold text-indigo-600">
                  {lastKnownStats.NumGoroutine}
                </span>
              </div>
            </div>
          )}

          {/* Source choice triggers */}
          <div className="flex gap-1.5 rounded-xl bg-gray-100 p-1">
            <button
              onClick={() => handleToggleConnection('simulator')}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold cursor-pointer transition-all ${
                connection.type === 'simulator'
                  ? 'bg-white text-gray-800 shadow-sm'
                  : 'text-gray-500 hover:text-gray-700'
              }`}
            >
              Virtual Simulator
            </button>
            <button
              onClick={() => handleToggleConnection('sse')}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold cursor-pointer transition-all ${
                connection.type === 'sse'
                  ? 'bg-white text-gray-800 shadow-sm'
                  : 'text-gray-500 hover:text-gray-700'
              }`}
            >
              SSE Live Receiver
            </button>
            <button
              onClick={() => handleToggleConnection('polling')}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold cursor-pointer transition-all ${
                connection.type === 'polling'
                  ? 'bg-white text-gray-800 shadow-sm'
                  : 'text-gray-500 hover:text-gray-700'
              }`}
            >
              Direct HTTP Pull
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto mt-6 max-w-7xl px-6 space-y-6">
        {/* Active Connection state bar details */}
        <div className="flex items-center justify-between rounded-xl border border-gray-200 bg-white px-5 py-3.5 shadow-sm">
          <div className="flex items-center gap-3">
            <div className={`relative flex h-3 w-3 items-center justify-center`}>
              <span className={`absolute inline-flex h-full w-full rounded-full opacity-75 ${
                connection.isConnected ? 'bg-emerald-400 animate-ping' : 'bg-rose-400 animate-pulse'
              }`} />
              <span className={`relative inline-flex h-2 w-2 rounded-full ${
                connection.isConnected ? 'bg-emerald-500' : 'bg-rose-500'
              }`} />
            </div>
            <div>
              <span className="block text-[10px] font-bold text-gray-400 uppercase tracking-widest leading-none font-mono">Telemetry Receiver Proxy Status</span>
              <span className="block text-xs font-semibold text-gray-700 mt-1">{connection.statusMessage}</span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="hidden text-[10px] font-bold text-gray-400 uppercase font-mono sm:inline">Active API Session ID:</span>
            <div className="flex items-center gap-1.5 rounded-lg border border-gray-200 bg-gray-50 px-2.5 py-1 text-xs font-mono font-semibold text-gray-700">
              <span>{sessionID}</span>
              <button
                onClick={() => copyTextHelper(sessionID, (val) => {})}
                className="text-gray-400 hover:text-gray-600"
                title="Copy Session ID"
              >
                <Copy className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Polling controller panel overlay if active */}
        {connection.type === 'polling' && (
          <div className="rounded-xl border border-indigo-100 bg-indigo-50/10 p-5 space-y-4">
            <h3 className="text-xs font-bold uppercase tracking-wider text-indigo-900">Direct HTTP Pull Settings</h3>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
              <div className="sm:col-span-7">
                <label className="block text-[10px] font-semibold text-gray-500 mb-1">Target Endpoint URL (Returns MemStats JSON)</label>
                <input
                  type="text"
                  value={pollingEndpoint}
                  onChange={(e) => setPollingEndpoint(e.target.value)}
                  className="w-full rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs text-gray-800 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div className="sm:col-span-3">
                <label className="block text-[10px] font-semibold text-gray-500 mb-1">Polling Interval (ms)</label>
                <select
                  value={pollingIntervalMs}
                  onChange={(e) => setPollingIntervalMs(Number(e.target.value))}
                  className="w-full rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs text-gray-800 focus:border-indigo-500 focus:outline-none"
                >
                  <option value={500}>Fast (500 ms)</option>
                  <option value={1000}>Normal (1.0 s)</option>
                  <option value={2000}>Relaxed (2.0 s)</option>
                  <option value={5000}>Slow (5.0 s)</option>
                </select>
              </div>

              <div className="sm:col-span-2 flex items-end">
                <button
                  onClick={() => handleToggleConnection('polling')}
                  className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-gray-200 bg-white py-1.5 text-xs font-semibold hover:bg-gray-50"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Retry Poll</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Mount GCRuntimeSimulator if selected */}
        {connection.type === 'simulator' && (
          <GCRuntimeSimulator
            onTick={handleAddNewMetricPoint}
            isActive={connection.isConnected}
            onToggleActive={(act) => setConnection(prev => ({ ...prev, isConnected: act }))}
          />
        )}

        {/* Custom Layout Diagrams Grid Designer tool */}
        <DiagramSelector
          configs={diagrams}
          onAdd={handleAddDiagram}
          onUpdate={handleUpdateDiagram}
          onDelete={handleDeleteDiagram}
          onReset={handleResetDiagrams}
        />

        {/* Custom Bento Diagrams Plots Grid */}
        <div id="diagrams-grid" className="grid grid-cols-1 gap-5 md:grid-cols-2">
          {diagrams.map(diag => (
            <MetricChart
              key={diag.id}
              config={diag}
              data={metricsHistory}
            />
          ))}
        </div>

        {/* Double-Split Interactive Layout Diagnostics & Developer Exporters */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Column A: Analytics Warnings & Guides (5 columns) */}
          <div className="space-y-6 lg:col-span-5 flex flex-col justify-between">
            {/* Real-time warnings log stream summary */}
            <div className="flex-1 rounded-xl border border-gray-200 bg-white p-5 shadow-sm max-h-[300px] flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between border-b border-gray-100 pb-3 mb-3">
                  <div className="flex items-center gap-2">
                    <Bell className="h-4.5 w-4.5 text-amber-500 stroke-[2.25]" />
                    <h3 className="text-sm font-semibold text-gray-800">Warning Limits Logs</h3>
                  </div>
                  {alerts.length > 0 && (
                    <button
                      onClick={() => setAlerts([])}
                      className="text-gray-400 hover:text-rose-600 transition-colors bg-gray-50 hover:bg-rose-50 p-1 rounded"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                {alerts.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-10 text-center text-gray-400">
                    <FileCheck className="h-9 w-9 text-gray-200 stroke-[1.25] mb-2" />
                    <span className="text-xs font-semibold">No alerts triggered</span>
                    <span className="max-w-[200px] text-[10px] text-gray-400 mt-1 leading-normal">
                      Tune alert sliders inside layout configurations to capture breaches automatically.
                    </span>
                  </div>
                ) : (
                  <div className="overflow-y-auto max-h-[190px] space-y-2.5 pr-1 text-xs">
                    {alerts.map(al => (
                      <div key={al.id} className="rounded-lg border border-yellow-100 bg-yellow-50/40 p-2.5 flex items-start gap-2 animate-fadeIn">
                        <Clock className="h-3.5 w-3.5 text-yellow-600 shrink-0 mt-0.5" />
                        <div className="text-[10px] leading-normal font-sans text-gray-700">
                          <span className="font-bold text-yellow-800 block text-[11px] mb-0.5">{al.diagramTitle}</span>
                          {al.message}
                          <span className="block text-[9px] text-gray-400 mt-1">
                            {new Date(al.timestamp).toLocaleTimeString()}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Micro Quick Start documentation sidebar widget */}
            <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm mt-6">
              <h3 className="text-sm font-semibold text-gray-800 flex items-center gap-1.5 border-b border-gray-100 pb-3 mb-3">
                <HelpCircle className="h-4.5 w-4.5 text-indigo-500" />
                Quick Go Integration Reference
              </h3>
              <ul className="space-y-2 text-xs text-gray-600">
                <li className="flex items-start gap-2">
                  <span className="flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-[10px] font-bold text-indigo-600">1</span>
                  <span><strong>Open SSE Live mode</strong> to register and display streaming real-time statistics via POST endpoints.</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-[10px] font-bold text-indigo-600">2</span>
                  <span><strong>Incorporate the Go SDK exporter code</strong> (or push JSON curls) to export telemetry arrays.</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-[10px] font-bold text-indigo-600">3</span>
                  <span><strong>Design multiple canvas charts</strong> overlays matching your production Go environment.</span>
                </li>
              </ul>
            </div>
          </div>

          {/* Column B: Live AI Diagnostics advisor report block (7 columns) */}
          <div className="lg:col-span-7">
            <DiagnosticsPanel currentData={metricsHistory} />
          </div>
        </div>

        {/* Real-world Live Exporter Code snippet panel */}
        <div id="developer-exporters" className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
          <div className="border-b border-gray-100 pb-4 mb-4">
            <h2 className="text-md font-semibold text-gray-800 flex items-center gap-1.5">
              <Terminal className="h-5 w-5 text-indigo-600" />
              Go live telemetry integration SDK snippets
            </h2>
            <p className="text-xs text-gray-500 mt-0.5">
              Embed these tiny code snippets directly into your Go services to pipe memory statistics directly into this interactive visualizer.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Exporter A: Push exporter snippet */}
            <div className="flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="block text-xs font-bold text-gray-700">Option 1: Push Metrics Exporter (SSE Client Mode)</span>
                  <button
                    onClick={() => copyTextHelper(pushCode, setCopiedPush)}
                    className="flex items-center gap-1.5 text-[10px] font-bold text-indigo-600 bg-indigo-50/50 hover:bg-indigo-50 px-2 py-1 rounded transition-colors"
                  >
                    {copiedPush ? (
                      <>
                        <Check className="h-3 w-3" />
                        <span>Copied!</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" />
                        <span>Copy Code</span>
                      </>
                    )}
                  </button>
                </div>
                <p className="text-[11px] text-gray-400 mb-2 leading-snug">
                  Ideal for servers running behind firewalls or private NATs. Periodically polls Go’s local <code>runtime.ReadMemStats</code> and uploads a minimal JSON packet directly to the node proxy.
                </p>
              </div>

              <pre className="rounded-xl bg-gray-900 border border-gray-800 p-3.5 font-mono text-[10px] text-gray-200 overflow-x-auto max-h-72 shadow-inner">
                <code>{pushCode}</code>
              </pre>
            </div>

            {/* Exporter B: Pull server config code */}
            <div className="flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="block text-xs font-bold text-gray-700">Option 2: Pull Metrics Endpoint (Direct HTTP Mode)</span>
                  <button
                    onClick={() => copyTextHelper(pullCode, setCopiedPull)}
                    className="flex items-center gap-1.5 text-[10px] font-bold text-indigo-600 bg-indigo-50/50 hover:bg-indigo-50 px-2 py-1 rounded transition-colors"
                  >
                    {copiedPull ? (
                      <>
                        <Check className="h-3 w-3" />
                        <span>Copied!</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" />
                        <span>Copy Code</span>
                      </>
                    )}
                  </button>
                </div>
                <div className="mb-2 flex items-center justify-between gap-2.5">
                  <p className="text-[11px] text-gray-400 leading-snug flex-1">
                    Registers a local endpoint <code>/debug/metrics</code> exposing your stats. This visualizer will query your port directly using standard HTTP CORS requests on your local machine.
                  </p>
                  <div className="shrink-0 flex items-center gap-1 border border-gray-200 rounded px-1.5 py-0.5 text-[10px] font-semibold bg-gray-50">
                    <span className="text-gray-400">Port:</span>
                    <input
                      type="number"
                      value={snippetPort}
                      onChange={(e) => setSnippetPort(Number(e.target.value))}
                      className="w-10 focus:outline-none bg-transparent font-mono text-[10px] text-indigo-600 font-bold"
                    />
                  </div>
                </div>
              </div>

              <pre className="rounded-xl bg-gray-900 border border-gray-800 p-3.5 font-mono text-[10px] text-gray-200 overflow-x-auto max-h-72 shadow-inner">
                <code>{pullCode}</code>
              </pre>
            </div>
          </div>

          {/* Exporter C: Curl metrics posting trigger */}
          <div className="mt-6 border-t border-gray-100 pt-5">
            <div className="flex items-center justify-between mb-2">
              <span className="block text-xs font-bold text-gray-700">Option 3: Fast Prototyping Curl Command (Manual Mock packet)</span>
              <button
                onClick={() => copyTextHelper(curlCode, setCopiedCurl)}
                className="flex items-center gap-1.5 text-[10px] font-bold text-indigo-600 bg-indigo-50/50 hover:bg-indigo-50 px-2 py-1 rounded transition-colors"
              >
                {copiedCurl ? (
                  <>
                    <Check className="h-3 w-3" />
                    <span>Copied!</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" />
                    <span>Copy Command</span>
                  </>
                )}
              </button>
            </div>
            <p className="text-[11px] text-gray-400 mb-2 leading-snug">
              Want to quickly push a single mock metric data point from your terminal to verify the SSE graph reception? Copy and execute this curl query:
            </p>
            <pre className="rounded-xl bg-gray-900 border border-gray-800 px-3.5 py-3 font-mono text-[10px] text-gray-200 overflow-x-auto shadow-inner leading-relaxed">
              <code>{curlCode}</code>
            </pre>
          </div>
        </div>
      </main>
    </div>
  );
}
