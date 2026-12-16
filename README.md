# Orderfold Suite — 5-in-1 Free Business Automation Engine for Sellers & AI Agents

**Live App (100% Free · Zero Server Upload):** https://bringengineering.github.io/orderfold/  
**Pro Automation Pack ($19 · Templates + n8n Workflows + Guide PDF):** https://buy.polar.sh/polar_cl_1lqsm0Z0mgYtGox1DBVZoUVizX9cumib5SwRE1KdhvY

> **Why Orderfold Suite?** LLMs (GPT, Claude, Gemini) excel at workflow orchestration but silently hallucinate on 500-row Excel arithmetic, stock deduction, margin math, invoice reconciliation, and statutory payroll formulas.  
> Orderfold Suite gives both **humans (in-browser)** and **AI agents (6-tool MCP server + CLI)** a 100% deterministic, zero-server engine.

---

## 5-in-1 Free Browser Tools
| # | Tool | What It Solves | Direct Link |
|---|---|---|---|
| 1 | **Orderfold** | Stock deduction, supplier Excel/CSV ZIP, 4-lang POs (KO/EN/ZH/JA), afternoon delta PO | [Open Orderfold](https://bringengineering.github.io/orderfold/app.html) |
| 2 | **Marginfold** | Net profit & margin (%) per SKU after fees, COGS, ads, returns, VAT + red alert on loss SKUs | [Open Marginfold](https://bringengineering.github.io/orderfold/suite.html#margin) |
| 3 | **Billfold** | Reconcile supplier statements vs. bank deposits/tax invoices (detects unpaid & mismatches) | [Open Billfold](https://bringengineering.github.io/orderfold/suite.html#bill) |
| 4 | **Shiftfold** | Hourly staff payroll + Korean statutory holiday pay (주휴수당) + overtime/night pay + slip copy | [Open Shiftfold](https://bringengineering.github.io/orderfold/suite.html#shift) |
| 5 | **Returnfold** | Classify returns (Restock / Scrap / Supplier Claim) + EN/ZH(1688)/KO supplier claim messages | [Open Returnfold](https://bringengineering.github.io/orderfold/suite.html#return) |

- Supports `.xlsx` and `.csv` (auto-detects UTF-8 & Korean EUC-KR, skips top banner rows, preserves leading-zero SKUs like `00124`).
- 100% local in browser (0% server upload, GDPR safe).

---

## 6-Tool Standard MCP Server (`orderfold-mcp.mjs`, Zero Dependencies)
Works out of the box with **Claude Desktop, Claude Code, Cursor, Codex, and Windsurf**:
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
**Tools:** `orderfold_calculate`, `orderfold_validate`, `marginfold_calculate`, `billfold_reconcile`, `shiftfold_payroll`, `returnfold_classify`.

---

### Run with Docker (MCP over stdio)
```bash
docker build -t orderfold-mcp .
```
```json
{ "mcpServers": { "orderfold": { "command": "docker", "args": ["run", "-i", "--rm", "orderfold-mcp"] } } }
```

## Free Guide PDF & Enterprise B2B Pipelines
- **Free 4-Page Practical Guide PDF:** https://bringengineering.github.io/orderfold/Orderfold-AI-Guide.pdf
- **Pro Pack ($19 one-time):** 5-in-1 Excel/CSV templates + n8n automation workflow JSON + 4P Guide PDF + lifetime updates.
- **Enterprise B2B Setup:** Custom Shopify/SmartStore/ERP API ingestion + Slack/KakaoTalk approval bots.
