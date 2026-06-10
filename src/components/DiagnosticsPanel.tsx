/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { GoMemStats } from '../types';
import { Bot, Sparkles, Send, BookOpen, AlertCircle, Copy, Check, Terminal } from 'lucide-react';

interface DiagnosticsPanelProps {
  currentData: GoMemStats[];
}

export const DiagnosticsPanel: React.FC<DiagnosticsPanelProps> = ({ currentData }) => {
  const [activeTab, setActiveTab] = useState<'metrics' | 'gctrace'>('metrics');
  const [gctraceText, setGctraceText] = useState(
    `gc 17 @2.304s 1%: 0.057+1.3+0.016 ms clock, 0.45+1.2/1.0/2.7+0.13 ms cpu, 4->5->9 MB, 5 MB goal, 0 ms memory barrier, 8 P\ngc 18 @3.112s 2%: 0.111+2.4+0.022 ms clock, 0.88+2.2/1.5/4.1+0.18 ms cpu, 8->9->15 MB, 10 MB goal, 0 ms memory barrier, 8 P`
  );
  const [isLoading, setIsLoading] = useState(false);
  const [errorVisible, setErrorVisible] = useState<string | null>(null);
  const [responseHtml, setResponseHtml] = useState<string>('');
  const [copied, setCopied] = useState(false);

  // Custom text-to-JSX formatter to handle Markdown elements beautifully without extra packages
  const renderDiagnosticResponse = (text: string) => {
    if (!text) return null;

    // Split paragraphs
    const paragraphs = text.split('\n');
    return (
      <div className="space-y-3 font-sans text-xs text-gray-700 leading-relaxed">
        {paragraphs.map((para, idx) => {
          const trimmed = para.trim();
          if (!trimmed) return null;

          // Rule 1: Header tags
          if (trimmed.startsWith('### ')) {
            return (
              <h4 key={idx} className="text-xs font-bold text-gray-950 mt-4 border-l-2 border-indigo-500 pl-2 uppercase">
                {trimmed.replace('### ', '')}
              </h4>
            );
          }
          if (trimmed.startsWith('## ')) {
            return (
              <h3 key={idx} className="text-sm font-bold text-indigo-950 mt-5 mb-2 flex items-center gap-1.5 border-b border-gray-100 pb-1">
                <Sparkles className="h-4 w-4 text-indigo-500 shrink-0" />
                {trimmed.replace('## ', '')}
              </h3>
            );
          }

          // Rule 2: Unordered lists
          if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
            const rawContent = trimmed.substring(2);
            return (
              <ul key={idx} className="list-disc pl-5 my-1 space-y-1">
                <li>{renderBoldFormatting(rawContent)}</li>
              </ul>
            );
          }

          // Rule 3: Go Code Blocks
          if (trimmed.startsWith('```')) {
            if (trimmed === '```' || trimmed === '```go' || trimmed === '```golang') return null; // skipped boundaries
            return (
              <pre key={idx} className="rounded-lg bg-gray-900 px-3.5 py-3 font-mono text-[10px] text-gray-100 overflow-x-auto my-3 border border-gray-800 shadow-inner">
                <code>{trimmed.replace(/```(go|golang|sh|json)?/, '')}</code>
              </pre>
            );
          }

          // Standard paragraph
          return <p key={idx} className="my-1.5">{renderBoldFormatting(trimmed)}</p>;
        })}
      </div>
    );
  };

  // Safe inner bold boldings parsing
  const renderBoldFormatting = (text: string) => {
    const parts = text.split(/\*\*(.*?)\*\*/g);
    return parts.map((part, i) => {
      // odd indices are captured bold strings
      if (i % 2 === 1) {
        return (
          <strong key={i} className="font-bold text-gray-900 bg-indigo-50 px-1 py-0.5 rounded text-[11px]">
            {part}
          </strong>
        );
      }
      // Standard text; handle single inline backticks in part
      const codeParts = part.split(/`(.*?)`/g);
      return codeParts.map((subPart, subIdx) => {
        if (subIdx % 2 === 1) {
          return (
            <code key={`code-${subIdx}`} className="bg-gray-100 text-rose-600 px-1 py-0.5 rounded font-mono text-[10px]">
              {subPart}
            </code>
          );
        }
        return subPart;
      });
    });
  };

  const executeAnalysis = async () => {
    setIsLoading(true);
    setErrorVisible(null);
    setResponseHtml('');

    try {
      let payload = {};
      if (activeTab === 'metrics') {
        const slicedData = currentData.slice(-30); // send last 30 intervals
        if (slicedData.length === 0) {
          throw new Error('No live metrics history is collected yet! Please run the simulator or connect a Go client to stream metrics before requesting analysis.');
        }
        payload = {
          type: 'metrics',
          data: slicedData
        };
      } else {
        if (!gctraceText.trim()) {
          throw new Error('Please paste some Go GC trace logs to evaluate.');
        }
        payload = {
          type: 'gctrace',
          text: gctraceText
        };
      }

      const response = await fetch('/api/diagnose', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(payload)
      });

      if (!response.ok) {
        const errBody = await response.json().catch(() => ({}));
        throw new Error(errBody.error || `Server responded with status ${response.status}`);
      }

      const data = await response.json();
      setResponseHtml(data.analysis || 'Analysis resolved with empty response.');
    } catch (err: any) {
      console.error(err);
      setErrorVisible(err.message || 'An unexpected failure occurred while analyzing with Gemini.');
    } finally {
      setIsLoading(false);
    }
  };

  const copyToClipboard = () => {
    if (!responseHtml) return;
    navigator.clipboard.writeText(responseHtml);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h2 className="flex items-center gap-2 text-md font-semibold text-gray-800">
            <Bot className="h-5 w-5 text-indigo-500" />
            Gemini GC Architect & Optimizer
          </h2>
          <p className="text-xs text-gray-500">
            Explain cryptic Go GC logs, isolate heap memory leaks, and get custom compile parameters from AI.
          </p>
        </div>

        {/* Tab Selection */}
        <div className="flex gap-1.5 rounded-lg bg-gray-100 p-1">
          <button
            onClick={() => setActiveTab('metrics')}
            className={`rounded-md px-3 py-1 text-xs font-semibold cursor-pointer transition-all ${
              activeTab === 'metrics'
                ? 'bg-white text-gray-800 shadow-sm'
                : 'text-gray-500 hover:text-gray-700'
            }`}
          >
            Diagnose Live Metrics
          </button>
          <button
            onClick={() => setActiveTab('gctrace')}
            className={`rounded-md px-3 py-1 text-xs font-semibold cursor-pointer transition-all ${
              activeTab === 'gctrace'
                ? 'bg-white text-gray-800 shadow-sm'
                : 'text-gray-500 hover:text-gray-700'
            }`}
          >
            Analyze Debug logs
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Input Interface Area */}
        <div className="flex flex-col justify-between lg:col-span-5">
          {activeTab === 'metrics' ? (
            <div className="rounded-xl border border-dashed border-gray-200 bg-gray-50/50 p-5 text-center flex-1 flex flex-col justify-center items-center">
              <Terminal className="h-9 w-9 text-indigo-400 mb-2.5" />
              <h3 className="text-xs font-bold text-gray-800">Ready to Analyze Live Profile</h3>
              <p className="mx-auto mt-1 max-w-sm text-[10px] text-gray-400 leading-normal">
                Will aggregate the latest {currentData.length} active runtime telemetry intervals (including allocations, pause times, and CPU costs) and request a diagnostic review.
              </p>
              <div className="mt-4 font-mono text-[10px] text-indigo-600 bg-indigo-50/30 px-3 py-1 rounded-full border border-indigo-100">
                Captured Data: {currentData.length} metrics points
              </div>
            </div>
          ) : (
            <div className="flex flex-col flex-1">
              <label className="block text-xs font-semibold text-gray-600 mb-1.5 flex items-center justify-between">
                <span>Paste Go Console GC Trace Lines (from gctrace=1):</span>
                <span className="text-[10px] text-indigo-500 font-mono font-normal">e.g. gc 17 @2.3s...</span>
              </label>
              <textarea
                value={gctraceText}
                onChange={(e) => setGctraceText(e.target.value)}
                rows={7}
                placeholder="Paste runtime GC logs here..."
                className="w-full flex-1 rounded-lg border border-gray-200 bg-gray-50/20 p-2.5 font-mono text-[10px] text-gray-700 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-1 focus:ring-indigo-500 leading-normal"
              />
            </div>
          )}

          <div className="mt-4 shrink-0">
            <button
              onClick={executeAnalysis}
              disabled={isLoading || (activeTab === 'metrics' && currentData.length === 0)}
              className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50"
            >
              {isLoading ? (
                <>
                  <div className="h-3 w-3 animate-spin rounded-full border-2 border-white border-t-transparent" />
                  <span>Generating optimization guidelines...</span>
                </>
              ) : (
                <>
                  <Send className="h-3.5 w-3.5" />
                  <span>Run Diagnostics Advisor</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Output Diagnostic Report Box */}
        <div className="flex flex-col rounded-xl border border-gray-200 bg-gray-50/40 p-4 lg:col-span-7 min-h-[300px]">
          <div className="mb-2.5 flex items-center justify-between border-b border-gray-100 pb-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-gray-700">
              <BookOpen className="h-4 w-4 text-gray-400" />
              <span>Optimizing Diagnostics Guidelines Report</span>
            </div>

            {responseHtml && (
              <button
                onClick={copyToClipboard}
                className="flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-2 py-1 text-[10px] font-semibold text-gray-600 hover:bg-gray-50 shadow-sm"
              >
                {copied ? (
                  <>
                    <Check className="h-3 w-3 text-emerald-500" />
                    <span>Copied!</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" />
                    <span>Copy Report</span>
                  </>
                )}
              </button>
            )}
          </div>

          <div className="flex-1 overflow-y-auto max-h-[340px] pr-1.5 text-xs">
            {errorVisible && (
              <div className="rounded-lg border border-rose-100 bg-rose-50 p-3.5 text-rose-700 flex items-start gap-2">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <div className="text-[11px] leading-normal font-sans">
                  <span className="font-semibold block mb-0.5">Analysis Failed</span>
                  {errorVisible}
                </div>
              </div>
            )}

            {!responseHtml && !isLoading && !errorVisible && (
              <div className="flex h-full flex-col items-center justify-center py-10 text-center text-gray-400">
                <Bot className="h-10 w-10 text-gray-300 stroke-[1.25] mb-2" />
                <span className="text-xs font-semibold">Diagnostic Report Console</span>
                <span className="max-w-[240px] text-[10px] text-gray-400 mt-1 leading-normal">
                  Press &quot;Run Diagnostics Advisor&quot; on the left to invoke the Gemini-powered interpreter.
                </span>
              </div>
            )}

            {isLoading && (
              <div className="flex h-full flex-col items-center justify-center py-10 text-center">
                <div className="flex items-center gap-1.5 mb-2.5">
                  <div className="h-1.5 w-1.5 rounded-full bg-indigo-500 animate-bounce" style={{ animationDelay: '0ms' }} />
                  <div className="h-1.5 w-1.5 rounded-full bg-indigo-500 animate-bounce" style={{ animationDelay: '150ms' }} />
                  <div className="h-1.5 w-1.5 rounded-full bg-indigo-500 animate-bounce" style={{ animationDelay: '300ms' }} />
                </div>
                <span className="text-[11px] font-medium text-gray-500">Gemini is analyzing your Go runtime telemetry metrics profile...</span>
                <span className="text-[9px] text-gray-400 mt-1 max-w-[220px] leading-normal">Constructing GOGC target triggers, heap allocation pools, and thread optimization strategies.</span>
              </div>
            )}

            {responseHtml && !isLoading && (
              <div className="bg-white border border-gray-150 rounded-xl px-4 py-3.5 shadow-inner">
                {renderDiagnosticResponse(responseHtml)}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
