/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import { GoMemStats } from '../types';
import { Play, Pause, Zap, Flame, AlertOctagon, HelpCircle, Activity } from 'lucide-react';

interface GCRuntimeSimulatorProps {
  onTick: (stats: GoMemStats) => void;
  isActive: boolean;
  onToggleActive: (active: boolean) => void;
}

type WorkloadType = 'idle' | 'leak' | 'high_alloc' | 'heavy_gc' | 'goroutine_leak';

export const GCRuntimeSimulator: React.FC<GCRuntimeSimulatorProps> = ({
  onTick,
  isActive,
  onToggleActive
}) => {
  const [workload, setWorkload] = useState<WorkloadType>('idle');
  const timerRef = useRef<NodeJS.Timeout | null>(null);

  // Simulation internal states
  const simState = useRef({
    heapAlloc: 45 * 1024 * 1024, // starts at 45MB
    totalAlloc: 45 * 1024 * 1024,
    sys: 150 * 1024 * 1024, // 150MB obtained
    heapSys: 100 * 1024 * 1024,
    heapIdle: 55 * 1024 * 1024,
    heapInuse: 45 * 1024 * 1024,
    heapReleased: 10 * 1024 * 1024,
    heapObjects: 50000,
    stackInuse: 2 * 1024 * 1024,
    numGoroutine: 12,
    numGC: 0,
    totalGCFraction: 0,
    leakedMemoryBytes: 0,
    mspanInuse: 1.2 * 1024 * 1024,
    mcacheInuse: 120 * 1024,
    mallocs: 120000,
    frees: 70000,
    nextGC: 90 * 1024 * 1024, // Trigger target (starts at double the heap alloc)
  });

  // Keep a reference to current workload to use in interval tick
  const workloadRef = useRef<WorkloadType>(workload);
  useEffect(() => {
    workloadRef.current = workload;
  }, [workload]);

  useEffect(() => {
    if (isActive) {
      timerRef.current = setInterval(() => {
        const state = simState.current;
        const currentWorkload = workloadRef.current;

        // 1. Core Allocation logic depending on workload
        let bytesAllocatedThisTick = 0;
        let numGoroutinesDelta = 0;
        let baseObjectsCount = 50000;
        let randomNoise = Math.random() * 2 * 1024 * 1024 - 1 * 1024 * 1024; // +/- 1MB

        switch (currentWorkload) {
          case 'idle':
            // Small noise allocation, goroutines steady
            bytesAllocatedThisTick = 1.5 * 1024 * 1024 + Math.random() * 1 * 1024 * 1024;
            numGoroutinesDelta = Math.random() > 0.85 ? (Math.random() > 0.5 ? 1 : -1) : 0;
            baseObjectsCount = 45000 + Math.floor(Math.random() * 5000);
            break;

          case 'leak':
            // Allocates memory, some bytes are locked (leaked) and never freed
            bytesAllocatedThisTick = 6 * 1024 * 1024 + Math.random() * 4 * 1024 * 1024;
            state.leakedMemoryBytes += 4.5 * 1024 * 1024; // leak 4.5MB per tick
            numGoroutinesDelta = Math.random() > 0.9 ? 1 : 0;
            baseObjectsCount = 60000 + Math.floor(state.leakedMemoryBytes / 400);
            break;

          case 'high_alloc':
            // High temporary allocation rate, triggers rapid GC loops
            bytesAllocatedThisTick = 35 * 1024 * 1024 + Math.random() * 20 * 1024 * 1024;
            numGoroutinesDelta = Math.random() > 0.70 ? (Math.random() > 0.5 ? 2 : -2) : 0;
            baseObjectsCount = 180000 + Math.floor(Math.random() * 30000);
            break;

          case 'heavy_gc':
            // Allocates moderate but holds thousands of live connected pointers
            bytesAllocatedThisTick = 12 * 1024 * 1024 + Math.random() * 6 * 1024 * 1024;
            baseObjectsCount = 650000 + Math.floor(Math.random() * 50000); // Massive object graph
            break;

          case 'goroutine_leak':
            // Blocked channels simulation: spawning massive goroutines accumulating stack memory
            bytesAllocatedThisTick = 300 * 1024 + Math.random() * 100 * 1024;
            numGoroutinesDelta = 18 + Math.floor(Math.random() * 10); // Spawning 18-28 unblocked/blocked per sec
            baseObjectsCount = 50000 + state.numGoroutine * 2;
            break;
        }

        // Apply allocations
        state.heapAlloc += bytesAllocatedThisTick;
        state.totalAlloc += bytesAllocatedThisTick;
        state.mallocs += Math.floor(bytesAllocatedThisTick / 150);

        // Manage goroutines boundaries
        state.numGoroutine = Math.max(4, Math.min(25000, state.numGoroutine + numGoroutinesDelta));
        state.stackInuse = state.numGoroutine * 4096 + (currentWorkload === 'goroutine_leak' ? state.numGoroutine * 1024 : 0); // ~4-5KB stack per goroutine base
        state.stackSys = state.stackInuse * 1.5;

        // GC CPU fraction simulation based on load
        let baseCpuFraction = 0.001;
        if (currentWorkload === 'high_alloc') baseCpuFraction = 0.045 + Math.random() * 0.02;
        if (currentWorkload === 'heavy_gc') baseCpuFraction = 0.12 + Math.random() * 0.04; // Heavy sweep & mark!
        state.totalGCFraction = baseCpuFraction;

        // 2. Perform Garbage Collection if HeapAlloc exceeds NextGC target limit!
        let pauseNs = 0;
        if (state.heapAlloc >= state.nextGC) {
          state.numGC += 1;

          // Compute GC Pause times (nanoseconds)
          // Normal is 0.1ms (100,000 ns) to 0.4ms
          // Heavy GC workload simulates Stop-The-World (STW) mark/sweep slowdowns of 8-15ms
          let basePause = 150000 + Math.random() * 150000; // 0.15 - 0.3ms
          if (currentWorkload === 'heavy_gc') {
            basePause = 8 * 1000 * 1000 + Math.random() * 10 * 1000 * 1000; // 8ms - 18ms STW!
          } else if (currentWorkload === 'high_alloc') {
            basePause = 800000 + Math.random() * 600000; // 0.8ms - 1.4ms
          }
          pauseNs = Math.floor(basePause);

          // Recycle memory: retain leaked bytes, release temporary allocations
          const baseAliveHeap = 30 * 1024 * 1024; // base footprint
          const finalHeapSize = baseAliveHeap + state.leakedMemoryBytes + (currentWorkload === 'heavy_gc' ? 40 * 1024 * 1024 : 0);

          const bytesFreed = state.heapAlloc - finalHeapSize;
          state.frees += Math.floor(bytesFreed / 165);

          state.heapAlloc = finalHeapSize;
          
          // Re-calculate modern Go dynamic Go GC Target limit (GOGC is 100 by default, trigger limit doubles live heap size)
          state.nextGC = Math.max(60 * 1024 * 1024, state.heapAlloc * 2);
        }

        // Apply metadata fluctuations
        state.heapInuse = state.heapAlloc * 1.1;
        state.heapIdle = state.heapSys - state.heapInuse;
        state.heapReleased = Math.max(5 * 1024 * 1024, state.heapIdle * 0.25);
        state.sys = state.heapSys + state.stackSys + 35 * 1024 * 1024; // 35MB base run-time over-head

        // Build composite MemStats object
        const finalStats: GoMemStats = {
          timestamp: Date.now(),
          HeapAlloc: Math.max(1024, state.heapAlloc + randomNoise),
          TotalAlloc: state.totalAlloc,
          Sys: state.sys,
          Lookups: 0,
          Mallocs: state.mallocs,
          Frees: state.frees,
          HeapSys: state.heapSys,
          HeapIdle: Math.max(0, state.heapIdle),
          HeapInuse: state.heapInuse,
          HeapReleased: state.heapReleased,
          HeapObjects: Math.max(100, baseObjectsCount),
          StackInuse: state.stackInuse,
          StackSys: state.stackSys,
          MSpanInuse: state.mspanInuse,
          MSpanSys: state.mspanInuse * 1.25,
          MCacheInuse: state.mcacheInuse,
          MCacheSys: 256 * 1024,
          BuckHashSys: 1.4 * 1024 * 1024,
          GCSys: 4.5 * 1024 * 1024,
          OtherSys: 3.2 * 1024 * 1024,
          NextGC: state.nextGC,
          LastGC: Date.now() * 1000,
          PauseNs: pauseNs,
          NumGC: state.numGC,
          NumForcedGC: 0,
          GCCPUFraction: state.totalGCFraction,
          NumGoroutine: state.numGoroutine
        };

        onTick(finalStats);
      }, 1000);
    }

    return () => {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [isActive, onTick]);

  // Restart simulation helper
  const resetSimulation = () => {
    simState.current = {
      heapAlloc: 45 * 1024 * 1024,
      totalAlloc: 45 * 1024 * 1024,
      sys: 150 * 1024 * 1024,
      heapSys: 100 * 1024 * 1024,
      heapIdle: 55 * 1024 * 1024,
      heapInuse: 45 * 1024 * 1024,
      heapReleased: 10 * 1024 * 1024,
      heapObjects: 50000,
      stackInuse: 2 * 1024 * 1024,
      numGoroutine: 12,
      numGC: 0,
      totalGCFraction: 0,
      leakedMemoryBytes: 0,
      mspanInuse: 1.2 * 1024 * 1024,
      mcacheInuse: 120 * 1024,
      mallocs: 120000,
      frees: 70000,
      nextGC: 90 * 1024 * 1024,
    };
    onToggleActive(true);
  };

  return (
    <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="flex items-center gap-2 text-md font-semibold text-gray-800">
            <Activity className="h-5 w-5 text-emerald-500 animate-pulse" />
            Go GC simulator sandbox
          </h2>
          <p className="text-xs text-gray-500">
            Simulate diverse runtime scenarios to test your diagrams and check system diagnostics instantly.
          </p>
        </div>

        {/* Start/Stop Button toggle */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={() => onToggleActive(!isActive)}
            className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-semibold shadow-sm transition-all duration-200 cursor-pointer ${
              isActive
                ? 'bg-amber-600 hover:bg-amber-700 text-white'
                : 'bg-emerald-600 hover:bg-emerald-700 text-white'
            }`}
          >
            {isActive ? (
              <>
                <Pause className="h-3.5 w-3.5 fill-current" />
                <span>Pause Simulator</span>
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5 fill-current" />
                <span>Run Simulation</span>
              </>
            )}
          </button>

          <button
            onClick={resetSimulation}
            className="rounded-lg border border-gray-200 bg-gray-50 px-3 py-1.5 text-xs font-semibold text-gray-600 hover:bg-gray-100 transition-colors"
          >
            Reset State
          </button>
        </div>
      </div>

      {/* Simulator scenario cards */}
      <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-5">
        <button
          onClick={() => {
            setWorkload('idle');
            if (!isActive) onToggleActive(true);
          }}
          className={`group flex flex-col items-start gap-1 pb-2.5 pt-3 px-3 border rounded-xl text-left transition-all duration-200 cursor-pointer ${
            workload === 'idle'
              ? 'border-blue-500 bg-blue-50/50 ring-2 ring-blue-50'
              : 'border-gray-200 bg-gray-50/20 hover:border-gray-300 hover:bg-gray-50/50'
          }`}
        >
          <Activity className={`h-4.5 w-4.5 ${workload === 'idle' ? 'text-blue-500' : 'text-gray-400 group-hover:text-gray-500'}`} />
          <span className="text-[11px] font-bold text-gray-800 leading-none mt-1">Normal Service</span>
          <span className="text-[9px] text-gray-400 mt-0.5 leading-snug">Low allocations, minor sporadic requests.</span>
        </button>

        <button
          onClick={() => {
            setWorkload('leak');
            if (!isActive) onToggleActive(true);
          }}
          className={`group flex flex-col items-start gap-1 pb-2.5 pt-3 px-3 border rounded-xl text-left transition-all duration-200 cursor-pointer ${
            workload === 'leak'
              ? 'border-rose-500 bg-rose-50/50 ring-2 ring-rose-50'
              : 'border-gray-200 bg-gray-50/20 hover:border-gray-300 hover:bg-gray-50/50'
          }`}
        >
          <Zap className={`h-4.5 w-4.5 ${workload === 'leak' ? 'text-rose-500 animate-bounce' : 'text-gray-400 group-hover:text-gray-500'}`} />
          <span className="text-[11px] font-bold text-gray-800 leading-none mt-1">Memory Leak</span>
          <span className="text-[9px] text-gray-400 mt-0.5 leading-snug">Steady memory growth. Triggers alerts.</span>
        </button>

        <button
          onClick={() => {
            setWorkload('high_alloc');
            if (!isActive) onToggleActive(true);
          }}
          className={`group flex flex-col items-start gap-1 pb-2.5 pt-3 px-3 border rounded-xl text-left transition-all duration-200 cursor-pointer ${
            workload === 'high_alloc'
              ? 'border-emerald-500 bg-emerald-50/50 ring-2 ring-emerald-50'
              : 'border-gray-200 bg-gray-50/20 hover:border-gray-300 hover:bg-gray-50/50'
          }`}
        >
          <Flame className={`h-4.5 w-4.5 ${workload === 'high_alloc' ? 'text-emerald-500 animate-pulse' : 'text-gray-400 group-hover:text-gray-500'}`} />
          <span className="text-[11px] font-bold text-gray-800 leading-none mt-1">High Allocation</span>
          <span className="text-[9px] text-gray-400 mt-0.5 leading-snug">Spawns rapid objects, driving frequent GCs.</span>
        </button>

        <button
          onClick={() => {
            setWorkload('heavy_gc');
            if (!isActive) onToggleActive(true);
          }}
          className={`group flex flex-col items-start gap-1 pb-2.5 pt-3 px-3 border rounded-xl text-left transition-all duration-200 cursor-pointer ${
            workload === 'heavy_gc'
              ? 'border-purple-500 bg-purple-50/50 ring-2 ring-purple-50'
              : 'border-gray-200 bg-gray-50/20 hover:border-gray-300 hover:bg-gray-50/50'
          }`}
        >
          <AlertOctagon className={`h-4.5 w-4.5 ${workload === 'heavy_gc' ? 'text-purple-500' : 'text-gray-400 group-hover:text-gray-500'}`} />
          <span className="text-[11px] font-bold text-gray-800 leading-none mt-1">STW Latency Spike</span>
          <span className="text-[9px] text-gray-400 mt-0.5 leading-snug">High pointers load. Massive pause durations.</span>
        </button>

        <button
          onClick={() => {
            setWorkload('goroutine_leak');
            if (!isActive) onToggleActive(true);
          }}
          className={`group flex flex-col items-start gap-1 pb-2.5 pt-3 px-3 border rounded-xl text-left transition-all duration-200 cursor-pointer ${
            workload === 'goroutine_leak'
              ? 'border-amber-500 bg-amber-50/50 ring-2 ring-amber-50'
              : 'border-gray-200 bg-gray-50/20 hover:border-gray-300 hover:bg-gray-50/50'
          }`}
        >
          <HelpCircle className={`h-4.5 w-4.5 ${workload === 'goroutine_leak' ? 'text-amber-500 animate-pulse' : 'text-gray-400 group-hover:text-gray-500'}`} />
          <span className="text-[11px] font-bold text-gray-800 leading-none mt-1">Goroutine Leak</span>
          <span className="text-[9px] text-gray-400 mt-0.5 leading-snug">Blocked routines spike stack memory.</span>
        </button>
      </div>
    </div>
  );
};
