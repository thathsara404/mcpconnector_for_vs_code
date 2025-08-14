# TestMCP Server

A Model Context Protocol (MCP) server built with TypeScript that provides utility tools and Atlassian integrations for AI assistants like GitHub Copilot Chat.

## Overview

This MCP server implements several useful tools that AI models can use to assist with development tasks and project management. It's built using the official MCP SDK and demonstrates how to create MCP servers that integrate with AI assistants in VS Code.

## Features

### System Tools
- **Get Current Time**: Returns the current time in any timezone
- **Calculate**: Performs mathematical calculations safely
- **File Stats**: Provides detailed information about files and directories
- **System Info**: Returns comprehensive system information

### Atlassian Integration
- **Jira Tools**: Search issues, get detailed issue information with epic links and sprint data
- **Confluence Tools**: Search pages and retrieve detailed page content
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
3. **Configure Atlassian Credentials** (for Jira/Confluence tools):
   ```bash
   # Copy the example environment file
   cp .env.example .env
   
   # Edit .env file with your credentials
   CONFLUENCE_URL=https://your-confluence-instance.com
   CONFLUENCE_PERSONAL_TOKEN=your_confluence_personal_token_here
   JIRA_URL=https://your-jira-instance.com
   JIRA_PERSONAL_TOKEN=your_jira_personal_token_here
   ```
4. Build the project:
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

**System Tools:**
- "What time is it in Tokyo?"
- "Calculate 25 * 4 + 10"
- "Show me stats for the src directory"
- "What are the system specs of this machine?"

**Jira Integration:**
- "Search for bugs in project ABC"
- "Find issues assigned to john.doe@company.com"
- "Get details for issue ABC-123"
- "Show me all high priority issues"

**Confluence Integration:**
- "Search Confluence for API documentation"
- "Find pages about deployment process"
- "Get the content of page with ID 12345"

## Available Tools

### System Tools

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

### Jira Tools

#### jira_search
Search for Jira issues using JQL (Jira Query Language) or simple text queries.

**Parameters:**
- `query` (required): JQL query or simple search text
- `maxResults` (optional): Maximum number of results to return (default: 20)

#### jira_search_structured
Enhanced Jira search that analyzes natural language queries and constructs appropriate JQL.

**Parameters:**
- `userQuery` (required): Natural language query (e.g., "bugs assigned to me")
- `maxResults` (optional): Maximum number of results to return (default: 20)

#### jira_get_issue
Retrieve detailed information about a specific Jira issue, including epic links, sprint data, and story points.

**Parameters:**
- `issueKey` or `key` (required): Jira issue key (e.g., 'ABC-123')

### Confluence Tools

#### confluence_search
Search Confluence pages using CQL (Confluence Query Language) or simple text queries.

**Parameters:**
- `query` (required): Search query or CQL
- `maxResults` (optional): Maximum number of results to return (default: 20)

#### confluence_get_page
Retrieve detailed content of a specific Confluence page.

**Parameters:**
- `pageId` (required): Confluence page ID

## Development

### Project Structure
```
testmcp/
├── src/
│   ├── index.ts              # Main server implementation
│   ├── jira-connector.ts     # Jira API integration with epic links support
│   └── confluence-connector.ts # Confluence API integration
├── build/                    # Compiled TypeScript output
├── .env.example              # Environment configuration template
├── .env                      # Your actual credentials (git-ignored)
├── .vscode/
│   └── mcp.json             # MCP server configuration
├── .github/
│   └── copilot-instructions.md
└── package.json
```

### Scripts
- `npm run build` - Compile TypeScript to JavaScript
- `npm start` - Run the compiled server
- `npm run dev` - Build and run in one command

## Jira Integration Details

### Epic Links and Advanced Fields
The Jira integration includes comprehensive field mapping to extract maximum information from issues:

- **Epic Links**: Extracts epic information using multiple strategies:
  - Next-gen projects: Uses `parent` field for epic relationships
  - Classic projects: Uses `customfield_10014` (common epic link field)
  - Epic name resolution through additional API calls when needed

- **Sprint Information**: Extracts current sprint data from `customfield_10020`
- **Story Points**: Retrieves story point estimates from `customfield_10016`
- **Components**: Lists all project components associated with the issue
- **Fix Versions**: Shows target fix versions for the issue
- **Resolution**: Displays issue resolution when completed

### Custom Field Configuration
Different Jira instances may use different custom field IDs. The implementation handles the most common configurations, but you may need to adjust custom field IDs in `jira-connector.ts` if your instance uses different mappings:

```typescript
// Common custom field mappings (may vary by instance):
// customfield_10014 - Epic Link (classic projects)
// customfield_10020 - Sprint
// customfield_10016 - Story Points
```

### Authentication
Uses Atlassian API tokens for secure authentication. Create tokens at:
- Jira: `https://id.atlassian.com/manage-profile/security/api-tokens`
- Confluence: Same token can be used for both services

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
