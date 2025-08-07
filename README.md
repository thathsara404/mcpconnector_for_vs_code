# SampleMCP - Universal MCP Development Workspace

A complete Model Context Protocol (MCP) development environment featuring a VS Code extension and a test MCP server for seamless integration with GitHub Copilot Chat.

## 🚀 Quick Start (Debug Mode)

To test this MCP integration in debug mode:

1. **Update the path in mcpconnector**:
   - Navigate to `mcpconnector/src/extension.ts`
   - Update line 63: `testMcpPath` to match your local path to the `testmcp` directory
   ```typescript
   const testMcpPath = 'YOUR_PATH_TO/SampleMCP/testmcp';
   ```

2. **Start debugging**:
   - Open the `mcpconnector` folder in VS Code
   - Go to **Run** → **Start Debugging** (or press F5)
   - A new VS Code instance will open with the extension loaded

3. **Test the integration**:
   - In the new VS Code instance, open GitHub Copilot Chat
   - Follow the instructions in `mcpconnector/README.md` for usage examples

## 📁 Project Structure

```
SampleMCP/
├── mcpconnector/          # VS Code Extension (Universal MCP Connector)
│   ├── src/               # Extension source code
│   ├── package.json       # Extension configuration
│   └── README.md          # 📖 Detailed extension documentation
│
├── testmcp/               # MCP Server (Test Implementation)
│   ├── src/               # Server source code  
│   ├── build/             # Compiled server output
│   └── README.md          # 📖 Detailed server documentation
│
└── README.md              # This file (global overview)
```

## 🎯 What This Does

- **mcpconnector**: A VS Code extension that bridges GitHub Copilot Chat with any MCP server
- **testmcp**: A sample MCP server providing tools for testing the integration

## 📚 Detailed Documentation

For comprehensive setup, usage, and development instructions, please refer to the module-specific README files:

- **Extension Documentation**: [`mcpconnector/README.md`](mcpconnector/README.md)
- **Server Documentation**: [`testmcp/README.md`](testmcp/README.md)

## 🛠️ Development Requirements

- **Node.js** (v18+)
- **VS Code** with GitHub Copilot extension
- **TypeScript** knowledge for customization

## 🎮 Quick Test Commands

After following the debug setup above, try these in Copilot Chat:

- `@mcp What time is it in London?`
- `@mcp Calculate 15% of 250`
- `@mcp Get system information`

## 🔗 Related Resources

- [Model Context Protocol Specification](https://modelcontextprotocol.io/llms-full.txt)
- [VS Code Extension API](https://code.visualstudio.com/api)
- [GitHub Copilot Extensibility](https://code.visualstudio.com/docs/copilot/copilot-extensibility-overview)

---

⚡ **Ready to start?** Head to the `mcpconnector` directory, open it in VS Code, update the path, and start debugging!
