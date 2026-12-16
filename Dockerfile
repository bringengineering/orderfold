# Orderfold MCP server (stdio) + CLI — zero dependencies
# Build: docker build -t orderfold-mcp .
# MCP:   docker run -i --rm orderfold-mcp
# CLI:   echo '{"orders":[...],"stock":[...]}' | docker run -i --rm --entrypoint node orderfold-mcp agent-cli.mjs
FROM node:22-alpine
WORKDIR /app
COPY orderfold-mcp.mjs agent-cli.mjs package.json ./
USER node
ENTRYPOINT ["node", "orderfold-mcp.mjs"]
