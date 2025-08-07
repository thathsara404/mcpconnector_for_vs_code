# Universal MCP Connector

A VS Code extension that creates a universal bridge between GitHub Copilot Chat and any Model Context Protocol (MCP) server. This extension automatically discovers MCP servers, establishes real MCP protocol connections, and makes all tools seamlessly available to Copilot Chat through a natural language interface.

## Features

- **Universal MCP Support**: Connects to any MCP server using real JSON-RPC protocol
- **Automatic Tool Discovery**: Dynamically discovers all tools from connected MCP servers via `tools/list`
- **Real MCP Protocol**: Implements full MCP initialization and communication protocol
- **Natural Language Interface**: Use `@mcp` chat participant for seamless tool access
- **Smart Model Selection**: Automatically selects Claude Sonnet 4 or best available language model
- **Auto-Server Discovery**: Finds and connects to MCP servers from configuration and known locations
- **Live Debugging**: Real-time logging and debugging commands for development

## How It Works

1. **Server Discovery**: Automatically discovers MCP servers from VS Code settings and known paths
2. **MCP Protocol Connection**: Establishes real JSON-RPC connections using stdio communication
3. **Tool Discovery**: Sends `tools/list` requests to discover all available tools dynamically
4. **VS Code Integration**: Registers discovered tools with VS Code's `vscode.lm.registerTool` API
5. **Chat Participant**: Provides `@mcp` interface that passes tools to language models
6. **Tool Routing**: Routes tool calls to appropriate MCP servers and returns results

## Quick Start

1. **Install**: Load the extension in VS Code
2. **Auto-Connect**: Extension automatically connects to TestMCP server if available
3. **Test**: Use `@mcp what time is it?` in Copilot Chat
4. **Debug**: Press F12 → Console to see connection logs

## Configuration

### Automatic Discovery
The extension automatically discovers:
- **TestMCP Server**: `C:\Users\tudugampal\Downloads\testmcp\build\index.js`
- **User-Configured Servers**: From VS Code settings

### Manual Configuration
Add servers to VS Code settings (`settings.json`):
```json
{
  "mcpConnector.servers": [
    {
      "id": "my-mcp-server",
      "name": "My MCP Server",
      "command": "node",
      "args": ["/path/to/server.js"],
      "cwd": "/path/to/server/directory"
    }
  ]
}
```

## Commands

- **MCP Connector: Show Info** - View connection status and available tools
- **MCP Connector: Test Connection** - Test and refresh all MCP connections  
- **MCP Connector: Debug Tools** - Check tool registration in VS Code
- **MCP Connector: Debug Models** - View available language models
- **MCP Connector: Add Server** - Add new MCP server (coming soon)

## Usage

### Chat Participant Interface
Use the `@mcp` chat participant for natural language tool access:

```
@mcp what time is it in London?
@mcp calculate 15% of 250  
@mcp system info
@mcp file stats C:\Users
```

### Available Tools (Auto-Discovered from TestMCP)
- **get_current_time** - Get current time in any timezone
- **calculate** - Perform mathematical calculations and expressions
- **system_info** - Get system information (OS, memory, CPU details)
- **file_stats** - Get file or directory statistics and information

## Example Workflow

1. Press F5 to launch Extension Development Host
2. See notification: "🎉 Universal MCP Connector activated! Available Tools: 4"
3. Open Copilot Chat and type: `@mcp what time is it in Tokyo?`
4. Watch the extension call TestMCP server and return natural response
5. Check F12 Console for detailed logs of MCP protocol communication

## Development

### Prerequisites
- Node.js and npm
- VS Code
- TestMCP server (optional but recommended for testing)

### Build and Test
```bash
npm install
npm run watch        # Start TypeScript compiler in watch mode
npm run watch:esbuild # Start esbuild bundler in watch mode
```

Then press F5 to launch Extension Development Host.

### Project Structure
```
src/
├── extension.ts              # Main Universal MCP Connector (876 lines)
├── extension-standard.ts     # Reference VS Code native implementation
└── test/
    └── extension.test.ts     # Test suite

resources/
└── mcp-icon.svg             # Chat participant icon
```

## Architecture

### Universal MCP Connector (`UniversalMcpConnector` class)
- **Server Discovery**: Scans settings and known paths for MCP servers
- **Connection Management**: Manages child processes and stdio communication
- **Protocol Implementation**: Full MCP JSON-RPC protocol (`initialize`, `tools/list`, `tools/call`)
- **Tool Registration**: Dynamic registration with VS Code language model API
- **Tool Routing**: Routes calls to appropriate servers based on tool names

### Chat Integration (`@mcp` participant)
- **Model Selection**: Prioritizes Claude Sonnet 4, falls back to available models
- **Tool Passing**: Explicitly passes discovered tools to language model requests
- **Two-Stage Response**: Tool execution followed by natural language summary
- **Error Handling**: Graceful error handling and user feedback

### Real MCP Protocol
- **Initialization**: Proper MCP handshake with protocol version and capabilities
- **Tool Discovery**: Dynamic tool listing via `tools/list` method
- **Tool Invocation**: Proper `tools/call` with parameters and result parsing
- **Stdio Communication**: JSON-RPC over stdin/stdout with line-delimited messages

## Requirements

- VS Code ^1.74.0
- Node.js (for MCP servers)
- GitHub Copilot extension (for chat functionality)

## Extension Settings

- `mcpConnector.servers`: Array of MCP server configurations
  - `id`: Unique identifier for the server
  - `name`: Display name for the server  
  - `command`: Executable command (e.g., "node")
  - `args`: Array of command arguments
  - `cwd`: Working directory (optional)
  - `env`: Environment variables (optional)

## Known Issues

- TestMCP server path is currently hardcoded to `C:\Users\tudugampal\Downloads\testmcp`
- Tool input schemas use fallbacks if not provided by MCP server
- Error handling could be more granular for different MCP protocol errors

## Debugging

### Console Logs (F12 → Console)
Look for these message patterns:
- `🚀 Universal MCP Connector is activating...`
- `🔌 Connecting to MCP server: [name]`
- `✅ Connected to [name], found [X] tools`
- `🔧 Calling MCP tool: [name] with input: [params]`
- `✅ Tool [name] result: [response]`

### Debug Commands
- Use `MCP Connector: Debug Tools` to check tool registration
- Use `MCP Connector: Show Info` to view connection status
- Use `MCP Connector: Debug Models` to verify language model availability

## Release Notes

### 0.0.1 - Universal MCP Connector

**Major Rewrite**: Complete redesign from simple MCP bridge to Universal MCP Connector

**New Features**:
- Real MCP protocol implementation with JSON-RPC over stdio
- Automatic MCP server discovery and connection
- Dynamic tool discovery via `tools/list` protocol method
- Universal compatibility with any MCP server
- `@mcp` chat participant with natural language interface
- Claude Sonnet 4 integration with intelligent model selection
- Comprehensive debugging and logging system
- Two-stage AI response system for natural conversation

**Architecture**: 876-line implementation with `UniversalMcpConnector` class managing the complete MCP lifecycle from discovery to tool execution.

**Testing**: Comprehensive test guide with step-by-step instructions and expected outputs.

---

Built with ❤️ for seamless MCP integration in VS Code
