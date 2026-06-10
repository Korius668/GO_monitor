/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export function generateGoSnippet(sessionID: string, appUrl: string, port: number = 8080): { pushCode: string; pullCode: string } {
  const protocol = appUrl.startsWith('https') ? 'https' : 'http';
  const cleanAppUrl = appUrl.replace(/^(https?:\/\/)?/, '').replace(/\/$/, '');
  const finalPushUrl = `${protocol}://${cleanAppUrl}/api/push?session=${sessionID}`;

  const pushCode = `package main

import (
\t"bytes"
\t"encoding/json"
\t"log"
\t"net/http"
\t"runtime"
\t"time"
)

// GoMemStats matches the schema expected by the Go GC Stats Visualizer.
type GoMemStats struct {
\tTimestamp     int64   \`json:"timestamp"\`
\tHeapAlloc     uint64  \`json:"HeapAlloc"\`
\tTotalAlloc    uint64  \`json:"TotalAlloc"\`
\tSys           uint64  \`json:"Sys"\`
\tLookups       uint64  \`json:"Lookups"\`
\tMallocs       uint64  \`json:"Mallocs"\`
\tFrees         uint64  \`json:"Frees"\`
\tHeapSys       uint64  \`json:"HeapSys"\`
\tHeapIdle      uint64  \`json:"HeapIdle"\`
\tHeapInuse     uint64  \`json:"HeapInuse"\`
\tHeapReleased  uint64  \`json:"HeapReleased"\`
\tHeapObjects   uint64  \`json:"HeapObjects"\`
\tStackInuse    uint64  \`json:"StackInuse"\`
\tStackSys      uint64  \`json:"StackSys"\`
\tMSpanInuse    uint64  \`json:"MSpanInuse"\`
\tMSpanSys      uint64  \`json:"MSpanSys"\`
\tMCacheInuse   uint64  \`json:"MCacheInuse"\`
\tMCacheSys     uint64  \`json:"MCacheSys"\`
\tBuckHashSys   uint64  \`json:"BuckHashSys"\`
\tGCSys         uint64  \`json:"GCSys"\`
\tOtherSys      uint64  \`json:"OtherSys"\`
\tNextGC        uint64  \`json:"NextGC"\`
\tLastGC        uint64  \`json:"LastGC"\`
\tPauseNs       uint64  \`json:"PauseNs"\`
\tNumGC         uint32  \`json:"NumGC"\`
\tNumForcedGC   uint32  \`json:"NumForcedGC"\`
\tGCCPUFraction float64 \`json:"GCCPUFraction"\`
\tNumGoroutine  int     \`json:"NumGoroutine"\`
}

// StartGCStatsExporter starts sending metrics to your custom dashboard.
func StartGCStatsExporter(endpoint string, interval time.Duration) {
\tclient := &http.Client{Timeout: 5 * time.Second}
\tticker := time.NewTicker(interval)

\tgo func() {
\t\tvar prevNumGC uint32
\t\tfor range ticker.C {
\t\t\tvar m runtime.MemStats
\t\t\truntime.ReadMemStats(&m)

\t\t\t// Calculate the average of the last few GC pauses, or just the most recent
\t\t\tvar lastPause uint64
\t\t\tif m.NumGC > prevNumGC {
\t\t\t\tlastPause = m.PauseNs[(m.NumGC-1)%256]
\t\t\t\tprevNumGC = m.NumGC
\t\t\t}

\t\t\tstats := GoMemStats{
\t\t\t\tTimestamp:     time.Now().UnixNano() / int64(time.Millisecond),
\t\t\t\tHeapAlloc:     m.Alloc,
\t\t\t\tTotalAlloc:    m.TotalAlloc,
\t\t\t\tSys:           m.Sys,
\t\t\t\tLookups:       m.Lookups,
\t\t\t\tMallocs:       m.Mallocs,
\t\t\t\tFrees:         m.Frees,
\t\t\t\tHeapSys:       m.HeapSys,
\t\t\t\tHeapIdle:      m.HeapIdle,
\t\t\t\tHeapInuse:     m.HeapInuse,
\t\t\t\tHeapReleased:  m.HeapReleased,
\t\t\t\tHeapObjects:   m.HeapObjects,
\t\t\t\tStackInuse:    m.StackInuse,
\t\t\t\tStackSys:      m.StackSys,
\t\t\t\tMSpanInuse:    m.MSpanInuse,
\t\t\t\tMSpanSys:      m.MSpanSys,
\t\t\t\tMCacheInuse:   m.MCacheInuse,
\t\t\t\tMCacheSys:     m.MCacheSys,
\t\t\t\tBuckHashSys:   m.BuckHashSys,
\t\t\t\tGCSys:         m.GCSys,
\t\t\t\tOtherSys:      m.OtherSys,
\t\t\t\tNextGC:        m.NextGC,
\t\t\t\tLastGC:        int64(m.LastGC),
\t\t\t\tPauseNs:       lastPause,
\t\t\t\tNumGC:         m.NumGC,
\t\t\t\tNumForcedGC:   m.NumForcedGC,
\t\t\t\tGCCPUFraction: m.GCCPUFraction,
\t\t\t\tNumGoroutine:  runtime.NumGoroutine(),
\t\t\t}

\t\t\tdata, err := json.Marshal(stats)
\t\t\tif err != nil {
\t\t\t\tlog.Printf("Failed to marshal GC metrics: %v", err)
\t\t\t\tcontinue
\t\t\t}

\t\t\tresp, err := client.Post(endpoint, "application/json", bytes.NewBuffer(data))
\t\t\tif err != nil {
\t\t\t\tlog.Printf("Failed to export GC metrics: %v", err)
\t\t\t\tcontinue
\t\t\t}
\t\t\tresp.Body.Close()
\t\t}
\t}()
}

func main() {
\tlog.Println("Starting application with GC stats exporter...")
\t
\t// Export stats every 1 second
\tendpoint := "${finalPushUrl}"
\tStartGCStatsExporter(endpoint, 1*time.Second)

\t// Your application code here
\tselect {}
}
`;

  const pullCode = `package main

import (
\t"encoding/json"
\t"fmt"
\t"log"
\t"net/http"
\t"runtime"
\t"time"
)

// GoMemStats matches the schema expected by the Go GC Stats Visualizer.
type GoMemStats struct {
\tTimestamp     int64   \`json:"timestamp"\`
\tHeapAlloc     uint64  \`json:"HeapAlloc"\`
\tTotalAlloc    uint64  \`json:"TotalAlloc"\`
\tSys           uint64  \`json:"Sys"\`
\tLookups       uint64  \`json:"Lookups"\`
\tMallocs       uint64  \`json:"Mallocs"\`
\tFrees         uint64  \`json:"Frees"\`
\tHeapSys       uint64  \`json:"HeapSys"\`
\tHeapIdle      uint64  \`json:"HeapIdle"\`
\tHeapInuse     uint64  \`json:"HeapInuse"\`
\tHeapReleased  uint64  \`json:"HeapReleased"\`
\tHeapObjects   uint64  \`json:"HeapObjects"\`
\tStackInuse    uint64  \`json:"StackInuse"\`
\tStackSys      \`json:"StackSys"\`
\tMSpanInuse    uint64  \`json:"MSpanInuse"\`
\tMSpanSys      uint64  \`json:"MSpanSys"\`
\tMCacheInuse   uint64  \`json:"MCacheInuse"\`
\tMCacheSys     uint64  \`json:"MCacheSys"\`
\tBuckHashSys   uint64  \`json:"BuckHashSys"\`
\tGCSys         uint64  \`json:"GCSys"\`
\tOtherSys      uint64  \`json:"OtherSys"\`
\tNextGC        uint64  \`json:"NextGC"\`
\tLastGC        uint64  \`json:"LastGC"\`
\tPauseNs       uint64  \`json:"PauseNs"\`
\tNumGC         uint32  \`json:"NumGC"\`
\tNumForcedGC   uint32  \`json:"NumForcedGC"\`
\tGCCPUFraction float64 \`json:"GCCPUFraction"\`
\tNumGoroutine  int     \`json:"NumGoroutine"\`
}

func metricsHandler(w http.ResponseWriter, r *http.Request) {
\t// Handle CORS so the dashboard can query this directly
\tw.Header().Set("Access-Control-Allow-Origin", "*")
\tw.Header().Set("Access-Control-Allow-Headers", "Content-Type")
\tw.Header().Set("Content-Type", "application/json")

\tvar m runtime.MemStats
\truntime.ReadMemStats(&m)

\tvar lastPause uint64
\tif m.NumGC > 0 {
\t\tlastPause = m.PauseNs[(m.NumGC-1)%256]
\t}

\tstats := GoMemStats{
\t\tTimestamp:     time.Now().UnixNano() / int64(time.Millisecond),
\t\tHeapAlloc:     m.Alloc,
\t\tTotalAlloc:    m.TotalAlloc,
\t\tSys:           m.Sys,
\t\tLookups:       m.Lookups,
\t\tMallocs:       m.Mallocs,
\t\tFrees:         m.Frees,
\t\tHeapSys:       m.HeapSys,
\t\tHeapIdle:      m.HeapIdle,
\t\tHeapInuse:     m.HeapInuse,
\t\tHeapReleased:  m.HeapReleased,
\t\tHeapObjects:   m.HeapObjects,
\t\tStackInuse:    m.StackInuse,
\t\tStackSys:      m.StackSys,
\t\tMSpanInuse:    m.MSpanInuse,
\t\tMSpanSys:      m.MSpanSys,
\t\tMCacheInuse:   m.MCacheInuse,
\t\tMCacheSys:     m.MCacheSys,
\t\tBuckHashSys:   m.BuckHashSys,
\t\tGCSys:         m.GCSys,
\t\tOtherSys:      m.OtherSys,
\t\tNextGC:        m.NextGC,
\t\tLastGC:        int64(m.LastGC),
\t\tPauseNs:       lastPause,
\t\tNumGC:         m.NumGC,
\t\tNumForcedGC:   m.NumForcedGC,
\t\tGCCPUFraction: m.GCCPUFraction,
\t\tNumGoroutine:  runtime.NumGoroutine(),
\t}

\tjson.NewEncoder(w).Encode(stats)
}

func main() {
\taddr := fmt.Sprintf("0.0.0.0:%d", ${port})
\thttp.HandleFunc("/debug/metrics", metricsHandler)
\t
\tlog.Printf("Starting pull-based metrics server on %s/debug/metrics", addr)
\tlog.Fatal(http.ListenAndServe(addr, nil))
}
`;

  return { pushCode, pullCode };
}
