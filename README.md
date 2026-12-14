# Orderfold — 100% Free Deterministic Purchase Order (PO) Engine for Humans & AI Agents

> **Why Orderfold?** LLMs (GPT, Claude, Gemini) hallucinate on 500-row Excel/CSV stock deduction, leading-zero SKUs (`00124`), and incremental afternoon delta orders.  
> Orderfold provides a **100% Free, Zero-Server, Deterministic PO Engine** (verified across 1,036 test cases) for both **browser users** and **AI Agents (MCP · CLI · JS API)**.

## Features
- **100% Free & Unlimited**: No row limits, no supplier limits, no login, no server upload (GDPR safe).
- **Real-World File Support**: `.xlsx` and `.csv` (auto-detects UTF-8 & Korean EUC-KR, auto-skips top title/banner rows).
- **8 Platform Presets**: Shopify, Amazon Seller Central, WooCommerce/Etsy, Naver SmartStore, Cafe24, Ably/Zigzag, Sabangnet/EasyAdmin.
- **4-Language Supplier PO Messages**: Instant copy for Korean (KakaoTalk), English (WhatsApp/Email), Chinese (1688/WeChat), and Japanese (LINE).
- **Incremental Afternoon Delta PO**: Lock your morning batch, upload afternoon cumulative orders, and extract only the net new quantities.

## Quick Start for AI Agents

### 1. Standard MCP Server (`orderfold-mcp.mjs`, Zero Dependencies)
Add to **Claude Desktop / Claude Code / Cursor / Codex**:
```json
{
  "mcpServers": {
    "orderfold": {
      "command": "node",
      "args": ["/path/to/orderfold-mcp.mjs"]
    }
  }
}
```
Available MCP tools: `orderfold_calculate`, `orderfold_validate`.

### 2. Single-File CLI (`agent-cli.mjs`)
```bash
echo '{"batch":"2026-12-14-AM","orders":[["O1","VendorA","00124","Black/F","3"]],"stock":[["VendorA","00124","Black/F","1"]]}' | node agent-cli.mjs
```

### 3. Browser Automation API (`app.html`)
```js
const po = window.OrderfoldAPI.run({ orders, stock });
```

## Enterprise / B2B Custom AI Pipeline
Need automated Shopify/SmartStore API ingestion, Slack/KakaoTalk approval bots, or custom supplier PO templates? Contact us via the consultation form on the landing page.
