#!/usr/bin/env node
/**
 * Orderfold Agent CLI v6.0 (Zero-Dependency Deterministic PO Engine)
 * Usage:
 *   echo '{"orders":[["O1","VendorA","00124","Black/F","3"]],"stock":[["VendorA","00124","Black/F","1"]]}' | node agent-cli.mjs
 *   node agent-cli.mjs input.json
 */
import fs from 'node:fs';

const cols = {
  orders: ['주문행ID', '거래처', '상품코드', '옵션', '수량'],
  stock: ['거래처', '상품코드', '옵션', '가용재고'],
  aliases: ['거래처', '원본 코드', '원본 옵션', '재고 코드', '재고 옵션'],
  sets: ['세트 거래처', '세트 코드', '세트 옵션', '구성 거래처', '구성 코드', '구성 옵션', '구성 수'],
  changes: ['변경ID', '원주문행ID', '변경 수량', '교환 코드', '교환 옵션'],
  rules: ['거래처', '상품코드', '옵션', '최소', '묶음', '최소부터 증분(1)', '목표 잔량', '단가', '경고 상한'],
  formats: ['거래처', '출력 순서', '제목 순서', '고정 문구', '마감 일시'],
  receipts: ['입고ID', '발주번호', '거래처', '상품코드', '옵션', '입고', '취소']
};

const key = a => JSON.stringify(a);
const sum = (a, f) => a.reduce((n, x) => n + f(x), 0);
const clean = t => String(t ?? '').trim();
const num = (t, min = 0) => /^\d+$/.test(t) && +t >= min && +t <= 99999999;
const bad = t => /[\p{Cc}\p{Cf}]|01[016789][ -]?\d{3,4}[ -]?\d{4}|\S+@\S+\.\S+/u.test(t);

function runOrderfold(input) {
  const s = Object.assign({
    channel: 'default', batch: '1', basis: '', orders: [], stock: [],
    aliases: [], ignore: false, checks: []
  }, input || {});

  const issues = [], stock = new Map(), groups = new Map(), orders = new Map();
  const fail = (table, i, msg) => issues.push({ table, i, msg });

  if (!s.ignore) {
    (s.stock || []).forEach((row, i) => {
      if (!Array.isArray(row) || row.length !== 4 || row.some(bad)) return fail('stock', i, 'invalid stock row');
      const [v, c, o, n] = row.map(clean);
      if (!v || !c || !o || !num(n)) return fail('stock', i, 'stock must be integer >= 0');
      const k = key([v, c, o]);
      if (stock.has(k)) return fail('stock', i, 'duplicate stock key');
      stock.set(k, +n);
    });
  }

  (s.orders || []).forEach((row, i) => {
    if (!Array.isArray(row) || row.length !== 5 || row.some(bad)) return fail('orders', i, 'invalid order row or PII detected');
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
    const qty = g.n - used;
    rows.push({ ...g, used, qty });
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
        zh: `${v} 您好，采购订单（${s.batch}）：\n` + items.map(x => `- 货号 ${x.item[1]} / ${x.item[2]} : ${x.qty}件`).join('\n') + `\n合计：${totalQty}件`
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

const arg = process.argv[2];
const raw = arg ? fs.readFileSync(arg, 'utf8') : fs.readFileSync(0, 'utf8');
const out = runOrderfold(JSON.parse(raw));
process.stdout.write(JSON.stringify(out, null, 2) + '\n');
process.exit(out.ok ? 0 : 1);
