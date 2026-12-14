#!/usr/bin/env node
/**
 * Orderfold Standard MCP Server (Zero-Dependency JSON-RPC 2.0 over stdio)
 * Works out of the box with Claude Desktop, Claude Code, Cursor, Codex, Windsurf.
 *
 * Tools:
 *  - orderfold_calculate: Deterministic stock deduction & supplier PO breakdown (+ 4-lang messages)
 *  - orderfold_validate: Pre-flight check for non-integer qty, duplicates, missing stock, or PII
 */
import readline from 'node:readline';

const key = a => JSON.stringify(a);
const sum = (a, f) => a.reduce((n, x) => n + f(x), 0);
const clean = t => String(t ?? '').trim();
const num = (t, min = 0) => /^\d+$/.test(t) && +t >= min && +t <= 99999999;
const bad = t => /[\p{Cc}\p{Cf}]|01[016789][ -]?\d{3,4}[ -]?\d{4}|\S+@\S+\.\S+/u.test(t);

function runOrderfold(input) {
  const s = Object.assign({ batch: '1', orders: [], stock: [], ignore: false }, input || {});
  const issues = [], stock = new Map(), groups = new Map(), orders = new Map();
  const fail = (table, i, msg) => issues.push({ table, i, msg });

  if (!s.ignore) {
    (s.stock || []).forEach((row, i) => {
      if (!Array.isArray(row) || row.length !== 4 || row.some(bad)) return fail('stock', i, 'invalid stock row or PII');
      const [v, c, o, n] = row.map(clean);
      if (!v || !c || !o || !num(n)) return fail('stock', i, 'stock must be integer >= 0');
      const k = key([v, c, o]);
      if (stock.has(k)) return fail('stock', i, 'duplicate stock key');
      stock.set(k, +n);
    });
  }

  (s.orders || []).forEach((row, i) => {
    if (!Array.isArray(row) || row.length !== 5 || row.some(bad)) return fail('orders', i, 'invalid order row or PII');
    const [id, v, c, o, n] = row.map(clean);
    if (!id || !v || !c || !o || !num(n, 1)) return fail('orders', i, 'order qty must be integer >= 1');
    if (orders.has(id)) return fail('orders', i, 'duplicate orderRowId');
    orders.set(id, { id, item: [v, c, o], n: +n, i });
    const k = key([v, c, o]);
    if (!groups.has(k)) groups.set(k, { k, item: [v, c, o], n: 0 });
    groups.get(k).n += +n;
  });

  const rows = [];
  for (const g of groups.values()) {
    if (!s.ignore && !stock.has(g.k)) fail('stock', -1, `${g.item.join(' / ')} missing in stock`);
    const avail = s.ignore ? 0 : (stock.get(g.k) || 0);
    const used = Math.min(avail, g.n);
    rows.push({ ...g, used, qty: g.n - used });
  }

  const active = rows.filter(x => x.qty > 0);
  const suppliers = [...new Set(active.map(x => x.item[0]))].map(v => {
    const items = active.filter(x => x.item[0] === v);
    const totalQty = sum(items, x => x.qty);
    return {
      supplier: v,
      totalQty,
      items: items.map(x => ({ sku: x.item[1], option: x.item[2], ordered: x.n, stockUsed: x.used, orderQty: x.qty })),
      messages: {
        ko: `${v} 발주 요청 (${s.batch})\n` + items.map(x => `${x.item[1]} / ${x.item[2]} · ${x.qty}개`).join('\n') + `\n전체 ${totalQty}개`,
        en: `Hi ${v}, PO (${s.batch}):\n` + items.map(x => `- ${x.item[1]} (${x.item[2]}): ${x.qty} pcs`).join('\n') + `\nTotal: ${totalQty} pcs`,
        zh: `${v} 您好，采购订单（${s.batch}）：\n` + items.map(x => `- 货号 ${x.item[1]} / ${x.item[2]} : ${x.qty}件`).join('\n') + `\n合计：${totalQty}件`,
        ja: `${v} ご担当者様 (${s.batch})\n` + items.map(x => `・${x.item[1]} / ${x.item[2]}：${x.qty}点`).join('\n') + `\n合計：${totalQty}点`
      }
    };
  });

  return {
    ok: orders.size > 0 && issues.length === 0,
    batch: s.batch,
    totals: { ordered: sum(rows, x => x.n), stockUsed: sum(rows, x => x.used), netOrder: sum(active, x => x.qty) },
    issues,
    suppliers
  };
}

const TOOLS = [
  {
    name: 'orderfold_calculate',
    description: 'Deterministic stock deduction and supplier Purchase Order (PO) calculation with 4-language messages (ko/en/zh/ja). Prevents LLM arithmetic hallucinations.',
    inputSchema: {
      type: 'object',
      properties: {
        batch: { type: 'string', description: 'Batch ID (e.g. 2026-12-14-AM)' },
        orders: { type: 'array', description: 'Array of [orderRowId, supplier, sku, option, qty]' },
        stock: { type: 'array', description: 'Array of [supplier, sku, option, availableQty]' },
        ignore: { type: 'boolean', description: 'Skip stock deduction if true' }
      },
      required: ['orders']
    }
  },
  {
    name: 'orderfold_validate',
    description: 'Validate order & stock tables for non-integer quantities, duplicate order IDs, missing stock SKUs, or leaked PII (phone/email).',
    inputSchema: {
      type: 'object',
      properties: {
        orders: { type: 'array' },
        stock: { type: 'array' },
        ignore: { type: 'boolean' }
      },
      required: ['orders']
    }
  }
];

function send(msg) {
  process.stdout.write(JSON.stringify(msg) + '\n');
}

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on('line', line => {
  if (!line.trim()) return;
  let req;
  try { req = JSON.parse(line); } catch { return; }
  const { id, method, params } = req;
  if (method === 'initialize') {
    return send({
      jsonrpc: '2.0', id,
      result: {
        protocolVersion: '2024-11-05',
        capabilities: { tools: {} },
        serverInfo: { name: 'orderfold-mcp', version: '6.0.0' }
      }
    });
  }
  if (method === 'notifications/initialized') return;
  if (method === 'tools/list') {
    return send({ jsonrpc: '2.0', id, result: { tools: TOOLS } });
  }
  if (method === 'tools/call') {
    const name = params?.name;
    const args = params?.arguments || {};
    const out = runOrderfold(args);
    const payload = name === 'orderfold_validate'
      ? { ok: out.ok, issueCount: out.issues.length, issues: out.issues }
      : out;
    return send({
      jsonrpc: '2.0', id,
      result: { content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }] }
    });
  }
  if (id !== undefined) {
    send({ jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${method}` } });
  }
});
