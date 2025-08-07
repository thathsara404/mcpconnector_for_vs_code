# SampleMCP - Model Context Protocol Development Workspace

<!-- Use this file to provide workspace-specific custom instructions to Copilot. For more details, visit https://code.visualstudio.com/docs/copilot/copilot-customization#_use-a-githubcopilotinstructionsmd-file -->

This is a unified development workspace for Model Context Protocol (MCP) projects containing both a VS Code extension and an MCP server implementation.

## 🏗️ Project Architecture

### `/mcpconnector` - Universal MCP Connector Extension
**Type:** VS Code Extension  
**Purpose:** Bridge between GitHub Copilot Chat and MCP servers  
**Language:** TypeScript  

**Key Components:**
- Extension activation and MCP server registration
- Language model tool registration for Copilot integration
- Dynamic MCP server discovery and connection
- Tool invocation routing and result formatting

**Important VS Code APIs:**
- `lm.registerMcpServerDefinitionProvider` - Register MCP server providers
- `McpServerDefinitionProvider` - Interface for providing server definitions
- `LanguageModelTool` - Define tools available to language models
- `lm.registerTool` - Register tools for Copilot Chat access

### `/testmcp` - Test MCP Server
**Type:** MCP Server Implementation  
**Purpose:** Testing and demonstration MCP server  
**Language:** TypeScript  

**Key Components:**
- MCP server implementation using @modelcontextprotocol/sdk
- Tool definition and execution handlers
- Input validation using Zod schemas
- Stdio transport communication

## 🔧 Development Guidelines

### General Workspace Rules:
- Always use TypeScript with strict type checking
- Follow MCP specification patterns and conventions
- Implement proper error handling with McpError types
- Use Zod for all input validation and schema definition
- Test integration between extension and server locally

### For VS Code Extension Development (`/mcpconnector`):
- Use `get_vscode_api` with specific queries to fetch latest API references
- Follow VS Code extension development best practices
- Ensure proper activation events in package.json
- Test with multiple MCP servers, not just testmcp
- Handle MCP server connection failures gracefully

### For MCP Server Development (`/testmcp`):
- Strictly follow MCP specification patterns
- Tools must be defined in ListToolsRequestSchema handler
- Tool execution happens in CallToolRequestSchema handler
- Use appropriate ErrorCode values for different error types
- Communicate via stdio transport only

## 📋 Common Development Tasks

### Setting Up Development Environment:
```bash
# Install dependencies for both projects
cd mcpconnector && npm install
cd ../testmcp && npm install
```

### Building Projects:
```bash
# Build extension
cd mcpconnector && npm run compile

# Build MCP server
cd testmcp && npm run build
```

### Testing Integration:
1. Start the MCP server: `cd testmcp && npm start`
2. Launch VS Code with extension loaded
3. Test MCP tools through GitHub Copilot Chat
4. Verify tool registration and execution

## 📚 Key Resources
- [MCP Specification](https://modelcontextprotocol.io/llms-full.txt)
- [VS Code Extension API](https://code.visualstudio.com/api)
- [MCP SDK Documentation](https://github.com/modelcontextprotocol/create-python-server)
- [GitHub Copilot Extensibility](https://code.visualstudio.com/docs/copilot/copilot-extensibility-overview)

## 🎯 Code Quality Standards
- All code must pass TypeScript compilation with no errors
- Use ESLint configuration provided in each project
- Follow consistent naming conventions across both projects
- Document all public APIs and complex logic
- Write unit tests for critical functionality

## 🚀 Deployment Notes
- Extension can be packaged using `vsce package`
- MCP server should be published as npm package with proper bin configuration
- Test thoroughly before any releases
- Maintain compatibility with VS Code's MCP support