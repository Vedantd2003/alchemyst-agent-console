// Mock AI agent backend implementing the Alchemyst Agent Console protocol.
//
// Usage:
//   node server.js            (normal mode)
//   CHAOS=1 node server.js     (chaos mode)
//
// GET /log returns a rolling log of heartbeat + tool-ack timing, useful for
// verifying the PONG-within-3s and TOOL_ACK-within-2s requirements.

const http = require('http');
const { WebSocketServer, WebSocket } = require('ws');

const PORT = process.env.PORT || 4747;
const CHAOS = process.env.CHAOS === '1' || process.argv.includes('--mode') && process.argv[process.argv.indexOf('--mode') + 1] === 'chaos';

const OPENROUTER_API_KEY = process.env.OPENROUTER_API_KEY;
const OPENROUTER_MODEL = process.env.OPENROUTER_MODEL || 'nvidia/nemotron-nano-9b-v2:free';
const OPENROUTER_BASE = 'https://openrouter.ai/api/v1';

const RESPONSE_TEXT =
  "Sure, let me look into that for you. I'll check the current weather and then summarize what I find so you have a clear picture of conditions right now and over the next few hours.";

const WEATHER_RE = /\b(weather|temperature|forecast|rain|sunny|climate|humid|degrees?)\b/i;

// Streams response text. Uses OpenRouter when configured, falling back to the
// canned RESPONSE_TEXT (split into word-sized chunks) otherwise or on error.
async function* streamLLM(userContent) {
  if (!OPENROUTER_API_KEY) {
    for (const w of RESPONSE_TEXT.split(' ')) yield w + ' ';
    return;
  }

  let res;
  try {
    res = await fetch(`${OPENROUTER_BASE}/chat/completions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${OPENROUTER_API_KEY}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': 'https://alchemyst-agent-console.onrender.com',
        'X-Title': 'Alchemyst Agent Console',
      },
      body: JSON.stringify({
        model: OPENROUTER_MODEL,
        stream: true,
        messages: [
          {
            role: 'system',
            content:
              'You are a helpful AI agent inside a streaming console demo. Reply concisely (2-4 sentences), in plain text without markdown.',
          },
          { role: 'user', content: userContent || 'Hello!' },
        ],
      }),
    });
  } catch {
    for (const w of RESPONSE_TEXT.split(' ')) yield w + ' ';
    return;
  }

  if (!res.ok || !res.body) {
    for (const w of RESPONSE_TEXT.split(' ')) yield w + ' ';
    return;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('data:')) continue;

      const data = trimmed.slice('data:'.length).trim();
      if (data === '[DONE]') return;

      try {
        const json = JSON.parse(data);
        const delta = json?.choices?.[0]?.delta?.content;
        if (typeof delta === 'string' && delta.length > 0) yield delta;
      } catch {
        // ignore malformed SSE chunk
      }
    }
  }
}

const log = [];
function pushLog(entry) {
  log.push({ ts: Date.now(), ...entry });
  if (log.length > 500) log.shift();
}

function buildLargeSnapshot() {
  // ~500KB nested JSON payload.
  const rows = [];
  for (let i = 0; i < 2000; i++) {
    rows.push({
      id: i,
      label: `entity-${i}`,
      value: Math.random() * 1000,
      tags: ['alpha', 'beta', 'gamma'].slice(0, (i % 3) + 1),
      meta: { created: Date.now() - i * 1000, active: i % 2 === 0 },
    });
  }
  return { generated: Date.now(), rows };
}

const wss = new WebSocketServer({ noServer: true });

const server = http.createServer((req, res) => {
  if (req.url === '/log') {
    res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
    res.end(JSON.stringify(log.slice(-200), null, 2));
    return;
  }
  res.writeHead(200, { 'Content-Type': 'text/plain' });
  res.end(`agent-server ok (chaos=${CHAOS})\n`);
});

server.on('upgrade', (req, socket, head) => {
  if (req.url !== '/ws') {
    socket.destroy();
    return;
  }
  wss.handleUpgrade(req, socket, head, (ws) => {
    wss.emit('connection', ws, req);
  });
});

wss.on('connection', (ws) => {
  const conn = {
    ws,
    seq: 0,
    log: [], // sent messages, for RESUME replay
    pendingPings: new Map(), // challenge -> timeout handle
    pendingTools: new Map(), // call_id -> timeout handle
    timers: [],
    closed: false,
  };

  pushLog({ event: 'connect' });

  function nextSeq() {
    conn.seq += 1;
    return conn.seq;
  }

  function rawSend(msg) {
    if (conn.closed || ws.readyState !== WebSocket.OPEN) return;
    ws.send(JSON.stringify(msg));
  }

  function deliver(msg) {
    conn.log.push(msg);

    if (!CHAOS) {
      rawSend(msg);
      return;
    }

    // Chaos mode: occasionally duplicate a prior message and/or delay this
    // one, producing out-of-order delivery + duplicate seqs.
    if (conn.log.length > 1 && Math.random() < 0.12) {
      const dup = conn.log[Math.floor(Math.random() * (conn.log.length - 1))];
      setTimeout(() => rawSend(dup), Math.random() * 50);
    }

    if (Math.random() < 0.2) {
      const delay = 50 + Math.random() * 400;
      const t = setTimeout(() => rawSend(msg), delay);
      conn.timers.push(t);
    } else {
      rawSend(msg);
    }
  }

  function sendPing() {
    if (conn.closed) return;
    const seq = nextSeq();
    const challenge = Math.random().toString(36).slice(2);
    // Chaos mode occasionally sends a corrupt heartbeat with empty challenge.
    const corrupt = CHAOS && Math.random() < 0.25;
    const msg = { type: 'PING', seq, challenge: corrupt ? '' : challenge };
    deliver(msg);

    const expectedEcho = corrupt ? '' : challenge;
    const timeout = setTimeout(() => {
      pushLog({ event: 'PONG_TIMEOUT', seq, challenge: expectedEcho });
    }, 3000);
    conn.pendingPings.set(expectedEcho, { seq, sentAt: Date.now(), timeout });
    conn.timers.push(timeout);
  }

  function sendContextSnapshot(large) {
    const seq = nextSeq();
    const data = large
      ? buildLargeSnapshot()
      : {
          status: 'running',
          currentTask: 'fetch_weather',
          step: conn.log.filter((m) => m.type === 'CONTEXT_SNAPSHOT').length + 1,
          updatedAt: Date.now(),
        };
    deliver({ type: 'CONTEXT_SNAPSHOT', seq, context_id: 'ctx-1', data });
  }

  async function streamResponse(content) {
    const streamId = `stream-${Date.now()}`;
    const wantsWeather = WEATHER_RE.test(content);
    let toolFired = false;
    let chunkCount = 0;

    sendContextSnapshot(false);

    for await (const chunk of streamLLM(content)) {
      if (conn.closed) return;

      // Mid-stream tool call demo - only when the prompt is weather-related,
      // so the agent's tool use matches what it's actually talking about.
      if (wantsWeather && !toolFired && chunkCount >= 2) {
        toolFired = true;
        const callId = `call-${Date.now()}`;
        const toolSeq = nextSeq();
        deliver({
          type: 'TOOL_CALL',
          seq: toolSeq,
          call_id: callId,
          tool_name: 'get_weather',
          args: { location: 'San Francisco', units: 'metric' },
          stream_id: streamId,
        });

        const ackTimeout = setTimeout(() => {
          pushLog({ event: 'TOOL_ACK_TIMEOUT', call_id: callId });
        }, 2000);
        conn.pendingTools.set(callId, { sentAt: Date.now(), timeout: ackTimeout });
        conn.timers.push(ackTimeout);

        await delay(400);

        const resultSeq = nextSeq();
        deliver({
          type: 'TOOL_RESULT',
          seq: resultSeq,
          call_id: callId,
          result: { temperature: 18, condition: 'cloudy', humidity: 72 },
          stream_id: streamId,
        });

        // Trigger a large context snapshot occasionally to exercise the
        // 500KB lazy-rendering path.
        sendContextSnapshot(true);
      }

      const tokenSeq = nextSeq();
      deliver({ type: 'TOKEN', seq: tokenSeq, text: chunk, stream_id: streamId });
      chunkCount++;
      await delay(OPENROUTER_API_KEY ? 15 : 60);
    }

    const endSeq = nextSeq();
    deliver({ type: 'STREAM_END', seq: endSeq, stream_id: streamId });
  }

  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      pushLog({ event: 'PARSE_ERROR', raw: raw.toString().slice(0, 200) });
      return;
    }

    switch (msg.type) {
      case 'USER_MESSAGE':
        pushLog({ event: 'USER_MESSAGE', content: msg.content });
        streamResponse(String(msg.content ?? '')).catch((err) => {
          pushLog({ event: 'STREAM_ERROR', message: String(err) });
        });
        break;

      case 'PONG': {
        const pending = conn.pendingPings.get(msg.echo);
        if (pending) {
          clearTimeout(pending.timeout);
          pushLog({ event: 'PONG_OK', seq: pending.seq, latencyMs: Date.now() - pending.sentAt });
          conn.pendingPings.delete(msg.echo);
        } else {
          pushLog({ event: 'PONG_UNEXPECTED', echo: msg.echo });
        }
        break;
      }

      case 'TOOL_ACK': {
        const pending = conn.pendingTools.get(msg.call_id);
        if (pending) {
          clearTimeout(pending.timeout);
          pushLog({ event: 'TOOL_ACK_OK', call_id: msg.call_id, latencyMs: Date.now() - pending.sentAt });
          conn.pendingTools.delete(msg.call_id);
        } else {
          pushLog({ event: 'TOOL_ACK_UNEXPECTED', call_id: msg.call_id });
        }
        break;
      }

      case 'RESUME': {
        const lastSeq = Number(msg.last_seq) || 0;
        pushLog({ event: 'RESUME', last_seq: lastSeq });
        const replay = conn.log.filter((m) => typeof m.seq === 'number' && m.seq > lastSeq);
        for (const m of replay) rawSend(m);
        break;
      }

      default:
        pushLog({ event: 'UNKNOWN_MESSAGE', msg });
    }
  });

  ws.on('close', () => {
    conn.closed = true;
    for (const t of conn.timers) clearTimeout(t);
    pushLog({ event: 'disconnect' });
  });

  // Heartbeat every 4s.
  const heartbeatInterval = setInterval(sendPing, 4000);
  conn.timers.push(heartbeatInterval);
  sendPing();

  // Chaos mode: randomly drop the connection to exercise reconnection.
  if (CHAOS) {
    const dropTimer = setTimeout(() => {
      if (!conn.closed) {
        pushLog({ event: 'CHAOS_DROP' });
        ws.close();
      }
    }, 8000 + Math.random() * 12000);
    conn.timers.push(dropTimer);
  }
});

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

server.listen(PORT, () => {
  console.log(`agent-server listening on ws://localhost:${PORT}/ws (chaos=${CHAOS})`);
  console.log(`log endpoint: http://localhost:${PORT}/log`);
});
