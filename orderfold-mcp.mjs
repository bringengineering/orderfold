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

// BEGIN SUITE FX
const fxCodes = ['KRW','USD','JPY','CNY'];
function fxRows(rows, rates, fallback) {
  const missing = new Set();
  const items = rows.map(row => {
    const currency = row.currency || fallback || 'KRW';
    const raw = currency === 'KRW' ? 1 : rates?.[currency];
    const rate = typeof raw === 'number' || typeof raw === 'string' ? Number(raw) : NaN;
    const valid = fxCodes.includes(currency) && Number.isFinite(rate) && rate > 0;
    if (!valid) missing.add(currency);
    return {...row, currency, fxRate: valid ? rate : null};
  });
  return {items, warning: missing.size ? 'FX_REQUIRED: ' + [...missing].join(', ') : ''};
}
function toWon(row, amount) {
  const value = Number(amount) || 0;
  if (row.currency === 'KRW') return value;
  return row.fxRate === null ? null : Math.round(value * row.fxRate / (row.currency === 'JPY' ? 100 : 1));
}
function calcMargin(rows, includeVat = true, rates, currency) {
  const fx = fxRows(rows, rates, currency);
  let totRev = 0, totCost = 0, totProfit = 0, lossCount = 0;
  const items = fx.items.map(r => {
    const costKRW = toWon(r, r.cost);
    const qty = +r.qty || 0;
    const rev = (+r.price || 0) * qty;
    const fee = Math.round(rev * ((+r.feePct || 0) / 100));
    if (costKRW === null) return {...r, rev, fee, costKRW, profit:null, pct:null, isLoss:null, vat:null};
    const vat = includeVat ? Math.round((rev - costKRW * qty) / 11) : 0;
    const unitCost = (costKRW + (+r.ship || 0) + (+r.ad || 0) + (+r.ret || 0)) * qty;
    const profit = rev - fee - unitCost - vat;
    const pct = rev > 0 ? +(profit / rev * 100).toFixed(1) : 0;
    totRev += rev; totCost += fee + unitCost + vat; totProfit += profit;
    if (profit <= 0) lossCount++;
    return { ...r, costKRW, rev, fee, vat, profit, pct, isLoss: profit <= 0 };
  });
  if (fx.warning) return {ok:false, warning:fx.warning, items, totRev:null, totCost:null, totProfit:null, totalProfit:null, avgPct:null, lossCount:null};
  return { ok:true, totalProfit:totProfit, items, totRev, totCost, totProfit, avgPct: totRev > 0 ? +(totProfit / totRev * 100).toFixed(1) : 0, lossCount };
}

function classifyReturns(rows, rates, currency) {
  const fx = fxRows(rows, rates, currency);
  const restock = [], scrap = [], claim = [];
  fx.items.forEach(r => {
    r.refundKRW = toWon(r, r.refund ?? r.amount ?? r.refundAmount);
    if (r.status === 'unopened') restock.push(r);
    else if (r.status === 'used') scrap.push(r);
    else claim.push(r);
  });
  const bySupplier = new Map();
  claim.forEach(r => { if (!bySupplier.has(r.supplier)) bySupplier.set(r.supplier, []); bySupplier.get(r.supplier).push(r); });
  const claimsBySupplier = [...bySupplier.entries()].map(([supplier, items]) => {
    const total = items.reduce((a, x) => a + Number(x.qty ?? 1), 0);
    const en = `Hi ${supplier},\nWe received ${total} defective/wrong-item return(s) requiring refund/replacement:\n` +
      items.map(x => `- ${x.sku} (${x.option}) x${x.qty} [${x.status}: ${x.note}] (Order ${x.orderId})`).join('\n') +
      `\nPlease confirm credit note or replacement schedule. Thank you.`;
    const zh = `${supplier} 您好，本次收到 ${total} 件不良/错发退货，需申请退款或补发：\n` +
      items.map(x => `- 货号 ${x.sku} (${x.option}) x${x.qty} [${x.note}] (订单 ${x.orderId})`).join('\n') +
      `\n请确认处理方案，谢谢！`;
    const ko = `${supplier} 담당자님, 불량/오배송 반품 ${total}건 환불·교환 요청드립니다:\n` +
      items.map(x => `- ${x.sku} (${x.option}) ${x.qty}개 [${x.note}] (주문 ${x.orderId})`).join('\n') +
      `\n확인 부탁드립니다.`;
    return { supplier, total, items, messages: { en, zh, ko } };
  });
  const totalClaimKRW = fx.warning ? null : claim.reduce((sum,r) => sum + r.refundKRW * Number(r.qty ?? 1), 0);
  return {ok: !fx.warning, warning:fx.warning, totalClaimKRW, restock, scrap, claim, claimsBySupplier,
    counts:{restock:restock.length, scrap:scrap.length, claim:claim.length}};

}

// END SUITE FX
const fxSchema = {
  currency:{type:'string', enum:fxCodes, description:'Default for rows without currency'},
  fxRates:{type:'object', description:'KRW per USD, 100 JPY, or CNY. Required for foreign amounts.',
    properties:Object.fromEntries(fxCodes.slice(1).map(c=>[c,{type:'number',exclusiveMinimum:0}]))}
};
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
  },
  {
    name: 'marginfold_calculate',
    description: 'Calculate exact net profit and margin (%) per SKU after marketplace fee, COGS, shipping, ads, returns, and VAT. Flags loss-making SKUs.',
    inputSchema: { type: 'object', properties: { ...fxSchema, rows: { type:'array', items:{type:'object',properties:{currency:fxSchema.currency, cost:{type:'number',description:'Per unit in row currency'}}} }, includeVat: { type: 'boolean' } }, required: ['rows'] }
  },
  {
    name: 'billfold_reconcile',
    description: 'Reconcile supplier statements against bank deposits/tax invoices to detect exact differences, unpaid bills, or missing statements.',
    inputSchema: { type: 'object', properties: { statements: { type: 'array' }, deposits: { type: 'array' } }, required: ['statements', 'deposits'] }
  },
  {
    name: 'shiftfold_payroll',
    description: 'Deterministic weekly payroll & Korean statutory holiday pay (주휴수당) calculator for part-time/hourly staff.',
    inputSchema: { type: 'object', properties: { rows: { type: 'array' }, taxPct: { type: 'number' } }, required: ['rows'] }
  },
  {
    name: 'returnfold_classify',
    description: 'Classify e-commerce returns into Restock, Scrap, or Supplier Claim and generate EN/ZH(1688)/KO supplier claim messages.',
    inputSchema: { type: 'object', properties: { ...fxSchema, rows: { type:'array', items:{type:'object',properties:{currency:fxSchema.currency, refund:{type:'number',description:'Per unit in row currency'}}} } }, required: ['rows'] }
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
        serverInfo: { name: 'orderfold-mcp', version: '9.0.0' }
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
    let payload;
    if (name === 'marginfold_calculate') {
      payload = calcMargin(args.rows || [], args.includeVat !== false, args.fxRates, args.currency);
    } else if (name === 'billfold_reconcile') {
      const m = new Map();
      const add = (v, k, amt) => { if (!m.has(v)) m.set(v, { vendor: v, stmt: 0, dep: 0 }); m.get(v)[k] += +amt || 0; };
      (args.statements || []).forEach(s => add(clean(s.vendor), 'stmt', s.amount));
      (args.deposits || []).forEach(d => add(clean(d.vendor), 'dep', d.amount));
      const rows = [...m.values()].map(x => ({ ...x, diff: x.stmt - x.dep, status: x.stmt === x.dep ? 'MATCH' : x.dep === 0 ? 'UNPAID' : x.stmt === 0 ? 'MISSING_STMT' : 'MISMATCH' }));
      payload = { ok: true, issueCount: rows.filter(r => r.status !== 'MATCH').length, rows };
    } else if (name === 'shiftfold_payroll') {
      const taxPct = args.taxPct ?? 3.3;
      const items = (args.rows || []).map(r => {
        const base = Math.round((+r.wage || 0) * (+r.weekHours || 0));
        const holH = (r.fullAttend !== false && (+r.weekHours || 0) >= 15) ? Math.min(8, ((+r.weekHours || 0) / 40) * 8) : 0;
        const holidayPay = Math.round(holH * (+r.wage || 0));
        const gross = base + holidayPay + Math.round((+r.otHours || 0) * (+r.wage || 0) * 1.5) + Math.round((+r.nightHours || 0) * (+r.wage || 0) * 0.5);
        const net = gross - Math.round(gross * (taxPct / 100));
        return { name: r.name, base, holidayPay, gross, net };
      });
      payload = { ok: true, totalNet: items.reduce((a, x) => a + x.net, 0), items };
    } else if (name === 'returnfold_classify') {
      payload = classifyReturns(args.rows || [], args.fxRates, args.currency);
    } else {
      const out = runOrderfold(args);
      payload = name === 'orderfold_validate' ? { ok: out.ok, issueCount: out.issues.length, issues: out.issues } : out;
    }
    return send({
      jsonrpc: '2.0', id,
      result: { content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }] }
    });
  }
  if (id !== undefined) {
    send({ jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${method}` } });
  }
});
