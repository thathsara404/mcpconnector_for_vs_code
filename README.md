# SampleMCP - Universal Model Context Protocol Workspace

A comprehensive Model Context Protocol (MCP) development workspace that bridges VS Code with external tools and services through intelligent AI-driven interactions.

## 🏗️ Architecture Overview

This workspace contains two main components that work together to provide seamless AI-powered tool integration:

### `/mcpconnector` - Universal MCP Connector Extension
**Type:** VS Code Extension  
**Purpose:** Bridge between GitHub Copilot Chat and any MCP server  
**Language:** TypeScript  

**Key Features:**
- 🔌 Dynamic MCP server discovery and connection
- 🤖 Automatic tool registration with VS Code's language model API
- 🎯 Intelligent tool routing based on natural language queries
- 📡 Real MCP protocol communication via stdio
- 🔄 Hot-reloading of MCP servers and tools

### `/testmcp` - Extensible MCP Server
**Type:** MCP Server Implementation  
**Purpose:** Provides tools for various external services and utilities  
**Language:** TypeScript  

**Available Tools:**
- ⏰ **System Tools:** Time, calculations, file stats, system info
- 🎫 **Jira Integration:** Search issues, get ticket details, project management
- 📚 **Confluence Integration:** Search documentation, get page content, knowledge base access
- 🔧 **Extensible:** Easy to add new tools and integrations

## 🚀 Quick Start

### Prerequisites
- Node.js 18+ 
- VS Code with GitHub Copilot
- Git

### Installation

1. **Clone the repository:**
   ```bash
   git clone <repository-url>
   cd SampleMCP
   ```

2. **Install dependencies:**
   ```bash
   # Install testmcp dependencies
   cd testmcp
   npm install
   cd ..
   
   # Install mcpconnector dependencies  
   cd mcpconnector
   npm install
   cd ..
   ```

3. **Configure environment variables:**
   ```bash
   # Copy environment template
   cd testmcp
   cp .env.example .env
   
   # Edit .env with your credentials
   notepad .env
   ```

4. **Build both projects:**
   ```bash
   # Build testmcp server
   cd testmcp
   npm run build
   cd ..
   
   # Build VS Code extension
   cd mcpconnector
   npm run compile
   cd ..
   ```

5. **Install the VS Code extension:**
   - Open VS Code
   - Go to Extensions (Ctrl+Shift+X)
   - Click "..." → "Install from VSIX"
   - Select `mcpconnector/mcp-copilot-bridge-0.0.1.vsix`

## ⚙️ Configuration

### Environment Variables (testmcp/.env)

```env
# Jira Configuration
JIRA_URL=https://your-jira-instance.com
JIRA_PERSONAL_TOKEN=your_jira_token

# Confluence Configuration  
CONFLUENCE_URL=https://your-confluence-instance.com
CONFLUENCE_PERSONAL_TOKEN=your_confluence_token
```

### VS Code Settings

The extension automatically discovers MCP servers. You can also configure additional servers in VS Code settings:

```json
{
  "mcpConnector.servers": [
    {
      "id": "custom-server",
      "name": "Custom MCP Server", 
      "command": "node",
      "args": ["/path/to/server.js"],
      "cwd": "/path/to/server"
    }
  ]
}
```

## 🎯 Usage

### With GitHub Copilot Chat

Once installed, you can use natural language queries with `@mcp` in Copilot Chat:

```
@mcp what time is it in London?
@mcp show me my assigned Jira tickets
@mcp find API documentation in Confluence
@mcp get details for ticket ABC-123
@mcp search for "user authentication" in our docs
@mcp calculate 15% of 250
@mcp show recent pages in the DEV space
```

The AI automatically:
1. 🧠 Analyzes your natural language query
2. 🎯 Selects the appropriate MCP tool
3. 🔄 Calls the tool with proper parameters
4. 📊 Formats and presents the results

### Direct Tool Testing

Test tools directly without the extension:

```bash
cd testmcp
npm start

# In another terminal, test with MCP protocol:
echo '{"jsonrpc":"2.0","id":1,"method":"tools/list"}' | node build/index.js
```

## 🛠️ Adding New MCP Tools

### Step 1: Define Tool Schema

Add your tool's input schema in `testmcp/src/index.ts`:

```typescript
const MyToolArgsSchema = z.object({
  input: z.string().describe("Description of the input parameter"),
  optionalParam: z.number().optional().describe("Optional parameter"),
});
```

### Step 2: Register the Tool

Add your tool to the tools list in `setupToolHandlers()`:

```typescript
{
  name: "my_new_tool",
  description: "Description of what your tool does. Be specific about when the AI should use it.",
  inputSchema: {
    type: "object",
    properties: {
      input: {
        type: "string", 
        description: "Input parameter description",
      },
      optionalParam: {
        type: "number",
        description: "Optional parameter description",
      },
    },
    required: ["input"],
  } as any,
}
```

### Step 3: Implement Tool Handler

Add the case handler in the `CallToolRequestSchema` handler:

```typescript
case "my_new_tool": {
  try {
    const args = MyToolArgsSchema.parse(request.params.arguments);
    console.error(`[MCP] My tool called with: ${args.input}`);
    
    // Your tool logic here
    const result = await performMyToolOperation(args);
    
    return {
      content: [
        {
          type: "text",
          text: `Tool result: ${result}`,
        },
      ],
    };
  } catch (error) {
    console.error(`[MCP] My tool error:`, error);
    throw new McpError(
      ErrorCode.InvalidParams,
      `My tool error: ${error}`
    );
  }
}
```

### Step 4: Create Tool Implementation

Create a separate file for complex tools (e.g., `src/my-tool-connector.ts`):

```typescript
export class MyToolConnector {
  constructor(private config: any) {}
  
  async performOperation(input: string): Promise<string> {
    // Implementation here
    return "result";
  }
}
```

### Step 5: Update Extension Package.json

Add your new tool to the VS Code extension's package.json for proper AI integration:

**In `mcpconnector/package.json`:**

1. **Add activation event:**
```json
"activationEvents": [
  "onLanguageModelTool:my_new_tool",
  // ... other tools
]
```

2. **Add language model tool declaration:**
```json
"languageModelTools": [
  {
    "name": "my_new_tool",
    "displayName": "My New Tool",
    "modelDescription": "Description of when AI should use this tool. Be specific about use cases and example queries like 'do something specific'."
  },
  // ... other tools
]
```

### Step 6: Update Extension Logic (Optional)

For enhanced AI understanding, add tool descriptions in `mcpconnector/src/extension.ts`:

```typescript
case 'my_new_tool':
  return `Use this tool when users ask about [specific use case]. Perfect for queries like "do something specific".`;
```

### Step 7: Build and Test

```bash
# Build the MCP server
cd testmcp
npm run build

# Build the VS Code extension
cd ../mcpconnector
npm run compile

# Test the tool
cd ../testmcp
npm start
```

## 🔧 Development

### Project Structure

```
SampleMCP/
├── mcpconnector/           # VS Code Extension
│   ├── src/
│   │   └── extension.ts    # Main extension logic
│   ├── package.json        # Extension manifest
│   └── resources/          # Extension assets
├── testmcp/               # MCP Server
│   ├── src/
│   │   ├── index.ts       # Main server logic
│   │   ├── jira-connector.ts
│   │   └── confluence-connector.ts
│   ├── .env               # Environment variables
│   └── package.json       # Server dependencies
└── README.md              # This file
```

### Development Workflow

1. **Make changes** to tool implementations
2. **Update package.json** if adding new tools (add activation events and language model tool declarations)
3. **Build the server:** `cd testmcp && npm run build`
4. **Build the extension:** `cd mcpconnector && npm run compile`
5. **Debug extension:** Open `mcpconnector` in VS Code → Press `F5` → Test in Extension Development Host
6. **Test with Copilot:** Use `@mcp` queries in VS Code
7. **Debug:** Check VS Code Developer Console and terminal outputs

### Debugging

**VS Code Extension Development/Debugging:**
1. Open the `mcpconnector` folder in a new VS Code window
2. Press `F5` or go to **Run → Start Debugging**
3. This opens a new "Extension Development Host" window with your extension loaded
4. Test your MCP tools in the development window using `@mcp` commands
5. Debug output appears in the original VS Code window's Debug Console

**Server Logs:**
```bash
cd testmcp
npm start 2>&1 | tee server.log
```

**Extension Logs:**
- Open VS Code Developer Console (Help → Toggle Developer Tools)
- Look for `[MCP]` prefixed messages

**Tool Testing:**
```bash
# Test specific tool manually
cd testmcp
node -e "
const server = require('./build/index.js');
// Test tool logic
"
```

## 📚 Available Tools Reference

### System Tools
- `get_current_time` - Get current time in any timezone
- `calculate` - Perform mathematical calculations  
- `file_stats` - Get file/directory information
- `system_info` - Get system information

### Jira Tools
- `jira_search` - Search for issues using natural language
- `jira_get_issue` - Get detailed issue information

### Confluence Tools
- `confluence_search` - Search documentation and pages
- `confluence_get_page` - Get full page content

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch
3. Add your new tool following the guide above
4. Test thoroughly with various AI queries
5. Submit a pull request

## 📝 Examples

### Example Queries

**Time & Calculations:**
- "What time is it in Tokyo?"
- "Calculate the compound interest for $1000 at 5% for 3 years"

**Jira Integration:**
- "Show me all high priority bugs assigned to me"
- "What's the status of ticket PROJ-123?"
- "Find all open issues in the AUTH project"

**Confluence Integration:**
- "Find documentation about REST APIs"
- "Show me recent pages in the DEV space"
- "Get the content of the deployment guide"

**Combined Queries:**
- "Find Jira tickets related to the authentication API and show me the relevant documentation"

## 🔐 Security

- Environment variables are loaded securely via dotenv
- Personal tokens are not logged or exposed
- All HTTP requests use proper authentication headers
- Credentials are stored locally in `.env` files (not committed to git)

## 📄 License

MIT License - Feel free to use and modify for your needs.

## 🆘 Troubleshooting

### Common Issues

**"MCP Connector not initialized"**
- Check that the VS Code extension is installed and enabled
- Verify testmcp server is built: `cd testmcp && npm run build`

**"Tool not found"**
- Rebuild both projects: `npm run build` in both directories
- Restart VS Code
- Check Developer Console for errors

**"Authentication failed"**
- Verify your tokens in `testmcp/.env`
- Test connectivity: URLs should be accessible from your network
- Check token permissions in Jira/Confluence

**"No language model available"**
- Ensure GitHub Copilot is active in VS Code
- Try: `@mcp debug tools` to see available tools

### Getting Help

1. Check the Developer Console for detailed error messages
2. Look at server logs: `cd testmcp && npm start`
3. Test individual tools manually
4. Create an issue with error logs and steps to reproduce