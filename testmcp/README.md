# TestMCP Server

A Model Context Protocol (MCP) server built with TypeScript that provides utility tools for AI assistants like GitHub Copilot Chat.

## Overview

This MCP server implements several useful tools that AI models can use to assist with development tasks. It's built using the official MCP SDK and demonstrates how to create MCP servers that integrate with AI assistants in VS Code.

## Features

- **Get Current Time**: Returns the current time in any timezone
- **Calculate**: Performs mathematical calculations safely
- **File Stats**: Provides detailed information about files and directories
- **System Info**: Returns comprehensive system information
- Built with TypeScript for type safety
- Uses Zod for input validation
- Follows MCP specification standards
- **Integrates with GitHub Copilot Chat** via the Copilot MCP extension

## Installation

1. Clone or download this project
2. Install dependencies:
   ```bash
   npm install
   ```
3. Build the project:
   ```bash
   npm run build
   ```

## Usage with GitHub Copilot Chat

### Prerequisites
Make sure you have the **Copilot MCP** extension installed in VS Code. This allows GitHub Copilot Chat to discover and use MCP servers.

### Running the Server
To start the MCP server:
```bash
npm start
```

### Connecting to Copilot Chat
1. The server will run on stdio transport
2. The Copilot MCP extension should automatically discover servers configured in `.vscode/mcp.json`
3. You can now ask Copilot Chat to use tools from this server!

### Example Interactions with Copilot Chat
Try asking Copilot Chat things like:
- "What time is it in Tokyo?"
- "Calculate 25 * 4 + 10"
- "Show me stats for the src directory"
- "What are the system specs of this machine?"

## Available Tools

## Available Tools

#### get_current_time
Returns the current time in a specified timezone.

**Parameters:**
- `timezone` (optional): Timezone identifier (e.g., 'UTC', 'America/New_York', 'Europe/London')

#### calculate
Performs safe mathematical calculations.

**Parameters:**
- `expression` (required): Mathematical expression (e.g., '2 + 2', '10 * 5', '(25 + 15) / 4')

#### file_stats
Provides detailed statistics about files or directories.

**Parameters:**
- `path` (required): File or directory path to analyze

#### system_info
Returns comprehensive system information including OS, memory, CPU, and runtime details.

**Parameters:** None

## Development

### Project Structure
```
testmcp/
├── src/
│   └── index.ts          # Main server implementation
├── build/                # Compiled TypeScript output
├── .vscode/
│   └── mcp.json         # MCP server configuration
├── .github/
│   └── copilot-instructions.md
└── package.json
```

### Scripts
- `npm run build` - Compile TypeScript to JavaScript
- `npm start` - Run the compiled server
- `npm run dev` - Build and run in one command

## MCP Integration

This server integrates seamlessly with AI assistants through the Model Context Protocol:

### With GitHub Copilot Chat
1. Install the **Copilot MCP** extension in VS Code
2. Build and run this MCP server
3. The server is automatically configured via `.vscode/mcp.json`
4. Ask Copilot Chat to use the available tools!

### Configuration
The server is configured in `.vscode/mcp.json`:
```json
{
  "servers": {
    "testmcp-server": {
      "type": "stdio",
      "command": "node",
      "args": ["build/index.js"]
    }
  }
}
```

## How It Works

When you ask Copilot Chat something like "What time is it in London?", here's what happens:

1. **Copilot Chat** receives your question
2. **Copilot MCP extension** discovers available MCP servers
3. **AI model** decides which tool to use (`get_current_time`)
4. **MCP server** executes the tool and returns results
5. **Copilot Chat** presents the answer in natural language

This creates a powerful workflow where AI assistants can perform real actions and get real-time information!

## Contributing

Feel free to extend this server with additional tools and functionality. Follow the existing patterns for adding new tools:

1. Define the tool schema using Zod
2. Add the tool definition in the ListToolsRequestSchema handler
3. Implement the tool logic in the CallToolRequestSchema handler

## License

ISC
