/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import express from 'express';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI } from '@google/genai';
import dotenv from 'dotenv';

// Load environment variables
dotenv.config();

// Establish server-side Gemini client
let ai: GoogleGenAI | null = null;
const geminiApiKey = process.env.GEMINI_API_KEY;
if (geminiApiKey && geminiApiKey !== "MY_GEMINI_API_KEY") {
  try {
    ai = new GoogleGenAI({ apiKey: geminiApiKey });
    console.log("Successfully initialized Google Generative AI client.");
  } catch (err) {
    console.error("Failed to initialize GoogleGenAI client:", err);
  }
} else {
  console.warn("GEMINI_API_KEY is missing or contains placeholder. AI features will run in offline demo response mode.");
}

const app = express();
const PORT = 3000;

// Enable JSON body requests parsing
app.use(express.json());

// In-memory data store for rolling telemetry session streams (keep last 150 entries)
const sessionMetrics = new Map<string, any[]>();
// SSE Clients trackers: sessionID -> list of active express response streams
const sseClients = new Map<string, express.Response[]>();

// API 1: Receive metrics payload pushed from physical Go applications
app.post('/api/push', (req, res) => {
  const sessionID = (req.query.session as string) || 'default';
  const metrics = req.body;

  if (!metrics || typeof metrics !== 'object') {
    res.status(400).json({ error: 'Invalid metrics payload structure.' });
    return;
  }

  // Ensure metric timestamp is valid
  metrics.timestamp = metrics.timestamp || Date.now();

  // Update in-memory rolling list
  let list = sessionMetrics.get(sessionID) || [];
  list.push(metrics);
  if (list.length > 150) {
    list = list.slice(-150);
  }
  sessionMetrics.set(sessionID, list);

  // Broadcast to all active SSE streams connected for this session ID
  const clients = sseClients.get(sessionID) || [];
  clients.forEach(client => {
    try {
      client.write(`data: ${JSON.stringify(metrics)}\n\n`);
    } catch (err) {
      console.error("Failed to stream to client on session:", sessionID, err);
    }
  });

  res.json({ success: true, clientsRouted: clients.length });
});

// API 2: Establish a live server-sent-event event stream context
app.get('/api/stream', (req, res) => {
  const sessionID = (req.query.session as string) || 'default';

  // Setup streaming headers
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    'Connection': 'keep-alive',
    'Access-Control-Allow-Origin': '*'
  });
  res.write('\n');

  // Push existing metric history right away so chart pre-loads
  const history = sessionMetrics.get(sessionID) || [];
  res.write(`data: ${JSON.stringify({ type: 'history', history })}\n\n`);

  // Add client response tracker
  let list = sseClients.get(sessionID) || [];
  list.push(res);
  sseClients.set(sessionID, list);

  // Remove on connection close
  req.on('close', () => {
    let clients = sseClients.get(sessionID) || [];
    clients = clients.filter(c => c !== res);
    if (clients.length === 0) {
      sseClients.delete(sessionID);
    } else {
      sseClients.set(sessionID, clients);
    }
    res.end();
  });
});

// API 3: Clean connection sessions history cache
app.post('/api/clear', (req, res) => {
  const sessionID = (req.query.session as string) || 'default';
  sessionMetrics.delete(sessionID);
  res.json({ success: true, clearedSession: sessionID });
});

// API 4: Gemini memory diagnostics engine handler
app.post('/api/diagnose', async (req, res) => {
  const { type, text, data } = req.body;

  let prompt = '';
  if (type === 'metrics') {
    prompt = `You are a Senior Go runtime engineer and GC diagnostics advisor.
I have captured the following time-series memory and garbage collection telemetry stats from my running Go service:
${JSON.stringify(data, null, 2)}

Please provide:
1. ## Assessment: A brief critique of the performance (e.g. Memory footprint, thread count overhead, GC thrashing). Is there evidence of a memory leak or a goroutine leak?
2. ## Runtime Recommendations: Specific actionable advice. Suggest ideal values for GOGC or GOMEMLIMIT if appropriate, explaining exactly why.
3. ## Optimization Strategy: Concrete strategies to optimize these. For example, explain how using sync.Pool or avoiding pointers in map keys could assist this specific type of load. Provide a very small, clean Go code snippet showing how to use sync.Pool to reuse a slice or struct.
4. Print all response headings utilizing Markdown with custom syntax (e.g., start headings with '## Assessment' or '## Runtime Recommendations').
Keep your review elegant and extremely focused. Avoid long introductory filler.`;
  } else {
    prompt = `You are a Senior Go runtime engineer and GC diagnostics advisor.
A developer has pasted the following raw Go console output of GC trace logs (gotten via standard gctrace=1 environment execution):
${text}

Please provide:
1. ## Assessment: Break down what this trace output means in plain English. Interpret GC clock times (e.g. clock vs cpu mark/sweep overhead), memory transitions (before -> after -> live heap), and concurrent P goroutine limits.
2. ## Diagnostics: Check if the cycle frequency is too high, or if Stop-The-World (STW) mark phases are causing unacceptably high latencies. Explain the impact of the GC CPU percentage shown in the log.
3. ## Recommendations: Suggest specific, actionable parameters like modifying GOGC, or wrapping allocations via sync.Pool. Let include a small Go compile-ready snippet demonstrating the use of sync.Pool for object pooling.
4. Print all response headings utilizing Markdown with custom syntax (e.g., start headings with '## Assessment' or '## Diagnostics').
Keep your review elegant and extremely focused. Avoid long introductory filler.`;
  }

  // Check if Gemini API is available
  if (!ai) {
    // Return a beautiful mocked guideline response if offline / credentials missing
    console.log("No Gemini API key detected, reverting to high-fidelity template guidelines.");
    const sampleGoSnippet = `package main

import (
	"sync"
)

type ByteBuffer struct {
	data []byte
}

// Use sync.Pool to reuse buffer structures and avoid GC pressure.
var bufferPool = sync.Pool{
	New: func() interface{} {
		return &ByteBuffer{data: make([]byte, 1024)}
	},
}

func ProcessRequest() {
	buf := bufferPool.Get().(*ByteBuffer)
	defer bufferPool.Put(buf)

	// Use buf.data safely...
}`;

    const mockResponse = `## Assessment
Based on the metrics, there is a clear trend indicating an active **Memory Leak**. The live heap size (\`HeapAlloc\`) is steadily climbing and failing to return to a baseline after completing Garbage Collection cycles (\`NumGC\` increases but memory floor remains higher than previous cycles). Furthermore, physical memory released (\`HeapReleased\`) remains static, meaning memory pressure is mounting.

There are no severe signs of a Goroutine leak, as the active routine pool is stable around 12 to 15 concurrent routines. 

## Diagnostics
* **GC Pause times:** Average pauses are well within 0.2ms, which shows typical concurrent sweep efficiency.
* **GC CPU fraction:** Steady at under 1%, which is healthy. However, as the heap grows, GC mark phases will traverse more live root pointers, resulting in increased CPU usage and longer pause times.

## Recommendations
To alleviate this memory leak and reduce garbage collection overhead:

1. **Investigate slice accumulations:** Ensure your code isn't appending entries to a global slice or map without bounding or cleaning periodically.
2. **Apply Object Re-use:** For allocations that spawn micro-structs rapidly, wrap them using a global \`sync.Pool\` to prevent driving the Go garbage collector trigger.

Here is a snippet showing how to implement pool recycling for buffer allocations:

\`\`\`go
${sampleGoSnippet}
\`\`\`

3. **Set Memory Limits:** You can pass a runtime limit variable \`GOMEMLIMIT=256MiB\` to guarantee the runtime triggers GC aggressively before hitting container memory thresholds, mitigating Out-Of-Memory crashes.`;

    res.json({ analysis: mockResponse });
    return;
  }

  try {
    // Generate content using Gemini 2.5-flash as our core model
    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: prompt,
    });

    res.json({ analysis: response.text || 'Gemini concluded without generating analytical text.' });
  } catch (err: any) {
    console.error("Gemini invocation failed:", err);
    res.status(500).json({ error: `AI analysis failed: ${err.message || 'unknown error'}` });
  }
});

// Configure Vite middleware in development node, or static routes in production
async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    console.log("Configuring server with Vite development middleware...");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    console.log("Serving production bundle from dist folder...");
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Go GC Stats Visualizer server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
