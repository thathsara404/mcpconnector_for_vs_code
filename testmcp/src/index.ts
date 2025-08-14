#!/usr/bin/env node
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ErrorCode,
  ListToolsRequestSchema,
  McpError,
} from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import * as fs from "fs";
import * as path from "path";
import * as os from "os";
import * as dotenv from "dotenv";
import { JiraConnector } from "./jira-connector.js";
import { ConfluenceConnector } from "./confluence-connector.js";

// Load environment variables
dotenv.config();

// Define the arguments schemas for our tools
const GetTimeArgsSchema = z.object({
  timezone: z.string().optional().describe("Timezone to get time for (e.g., 'UTC', 'America/New_York')"),
});

const CalculateArgsSchema = z.object({
  expression: z.string().describe("Mathematical expression to calculate (e.g., '2 + 2', '10 * 5')"),
});

const WeatherArgsSchema = z.object({
  location: z.string().describe("Location to get weather for (e.g., 'New York', 'London')"),
});

const FileStatsArgsSchema = z.object({
  path: z.string().describe("File or directory path to get statistics for"),
});

const JiraSearchArgsSchema = z.object({
  userQuery: z.string().describe("Natural language question about Jira issues (e.g., 'show my assigned tickets', 'find bugs in project ABC', 'recent high priority issues')"),
  maxResults: z.number().optional().default(20).describe("Maximum number of results to return"),
});

const JiraIssueArgsSchema = z.object({
  issueKey: z.string().describe("Jira issue key (e.g., 'ABC-123')"),
});

const ConfluenceSearchArgsSchema = z.object({
  userQuery: z.string().describe("Natural language question about Confluence content (e.g., 'API documentation', 'user guides for project X', 'recent pages in DEV space')"),
  maxResults: z.number().optional().default(20).describe("Maximum number of results to return"),
  spaceKey: z.string().optional().describe("Specific Confluence space key to search in (optional)"),
});

const ConfluencePageArgsSchema = z.object({
  pageId: z.string().describe("Confluence page ID"),
});

class TestMCPServer {
  private server: Server;
  private jiraConnector: JiraConnector | null = null;
  private confluenceConnector: ConfluenceConnector | null = null;

  constructor() {
    this.server = new Server(
      {
        name: "testmcp-server",
        version: "0.1.0",
      },
      {
        capabilities: {
          tools: {},
        },
      }
    );

    this.initializeConnectors();
    this.setupToolHandlers();
    this.setupErrorHandling();
  }

  private initializeConnectors(): void {
    // Initialize Jira connector if credentials are available
    const jiraUrl = process.env.JIRA_URL;
    const jiraToken = process.env.JIRA_PERSONAL_TOKEN;
    
    if (jiraUrl && jiraToken) {
      this.jiraConnector = new JiraConnector(jiraUrl, jiraToken);
      console.error('[MCP] Jira connector initialized');
    } else {
      console.error('[MCP] Jira connector not initialized - missing JIRA_URL or JIRA_PERSONAL_TOKEN');
    }

    // Initialize Confluence connector if credentials are available
    const confluenceUrl = process.env.CONFLUENCE_URL;
    const confluenceToken = process.env.CONFLUENCE_PERSONAL_TOKEN;
    
    if (confluenceUrl && confluenceToken) {
      this.confluenceConnector = new ConfluenceConnector(confluenceUrl, confluenceToken);
      console.error('[MCP] Confluence connector initialized');
    } else {
      console.error('[MCP] Confluence connector not initialized - missing CONFLUENCE_URL or CONFLUENCE_PERSONAL_TOKEN');
    }
  }

  private setupErrorHandling(): void {
    this.server.onerror = (error) => console.error("[MCP Error]", error);
    process.on("SIGINT", async () => {
      await this.server.close();
      process.exit(0);
    });
  }

  private setupToolHandlers(): void {
    this.server.setRequestHandler(ListToolsRequestSchema, async () => {
      console.error("[MCP] ListTools requested");
      const tools = [
        {
          name: "get_current_time",
          description: "Get the current time in a specified timezone",
          inputSchema: {
            type: "object",
            properties: {
              timezone: {
                type: "string",
                description: "Timezone to get time for (e.g., 'UTC', 'America/New_York')",
              },
            },
          },
        },
        {
          name: "calculate",
          description: "Perform mathematical calculations",
          inputSchema: {
            type: "object",
            properties: {
              expression: {
                type: "string",
                description: "Mathematical expression to calculate (e.g., '2 + 2', '10 * 5')",
              },
            },
            required: ["expression"],
          },
        },
        {
          name: "file_stats",
          description: "Get statistics about files or directories in the current workspace",
          inputSchema: {
            type: "object",
            properties: {
              path: {
                type: "string",
                description: "File or directory path to get statistics for",
              },
            },
            required: ["path"],
          },
        },
        {
          name: "system_info",
          description: "Get basic system information",
          inputSchema: {
            type: "object",
            properties: {},
          },
        },
      ];

      // Add Jira tools if connector is available
      if (this.jiraConnector) {
        tools.push(
          {
            name: "jira_search",
            description: "Search for Jira issues using natural language queries. Ask about tickets, bugs, tasks assigned to you or others, project status, etc. The AI will automatically interpret your question and find relevant Jira issues. Accepts either 'userQuery' or 'query' parameter.",
            inputSchema: {
              type: "object",
              properties: {
                userQuery: {
                  type: "string",
                  description: "Natural language question about Jira issues (e.g., 'show my assigned tickets', 'find bugs in project ABC', 'recent high priority issues')",
                },
                query: {
                  type: "string", 
                  description: "Alternative to userQuery - natural language question about Jira issues",
                },
                maxResults: {
                  type: "number",
                  description: "Maximum number of results to return (default: 20)",
                  default: 20,
                },
              },
              required: [],
            } as any,
          },
          {
            name: "jira_get_issue",
            description: "Get detailed information about a specific Jira issue by its key (e.g., ABC-123)",
            inputSchema: {
              type: "object",
              properties: {
                issueKey: {
                  type: "string",
                  description: "Jira issue key (e.g., 'ABC-123')",
                },
              },
              required: ["issueKey"],
            } as any,
          },
          {
            name: "jira_debug_fields",
            description: "Debug tool to show all available fields for a Jira issue to help identify custom field mappings (especially for epic links)",
            inputSchema: {
              type: "object",
              properties: {
                issueKey: {
                  type: "string",
                  description: "Jira issue key to analyze (e.g., 'ABC-123')",
                },
              },
              required: ["issueKey"],
            } as any,
          },
          {
            name: "jira_get_context",
            description: "Get recently accessed Jira issues and their context for reference in follow-up questions",
            inputSchema: {
              type: "object",
              properties: {
                searchTerm: {
                  type: "string",
                  description: "Optional: search term to filter comments or issues (e.g., 'VOA', 'attachment')",
                },
              },
              required: [],
            } as any,
          },
          {
            name: "confluence_debug",
            description: "Debug tool to test Confluence connection and API response structure",
            inputSchema: {
              type: "object",
              properties: {},
              required: [],
            } as any,
          }
        );
      }

      // Add Confluence tools if connector is available
      if (this.confluenceConnector) {
        tools.push(
          {
            name: "confluence_search",
            description: "Search for Confluence pages and documentation using natural language queries. Ask about documentation, guides, APIs, processes, or any content stored in Confluence. The AI will automatically interpret your question and find relevant pages. Accepts either 'userQuery' or 'query' parameter.",
            inputSchema: {
              type: "object",
              properties: {
                userQuery: {
                  type: "string",
                  description: "Natural language question about Confluence content (e.g., 'API documentation', 'user guides for project X', 'recent pages in DEV space')",
                },
                query: {
                  type: "string",
                  description: "Alternative to userQuery - natural language question about Confluence content",
                },
                maxResults: {
                  type: "number",
                  description: "Maximum number of results to return (default: 20)",
                  default: 20,
                },
                spaceKey: {
                  type: "string",
                  description: "Specific Confluence space key to search in (optional)",
                },
              },
              required: [],
            } as any,
          },
          {
            name: "confluence_get_page",
            description: "Get the full content of a specific Confluence page by its ID",
            inputSchema: {
              type: "object",
              properties: {
                pageId: {
                  type: "string",
                  description: "Confluence page ID",
                },
              },
              required: ["pageId"],
            } as any,
          },
          {
            name: "confluence_get_from_url",
            description: "Get Confluence page content directly from a Confluence URL. Supports display URLs (/display/SPACEKEY/Page+Title) and pageId URLs (pageId=123456)",
            inputSchema: {
              type: "object",
              properties: {
                url: {
                  type: "string",
                  description: "Full Confluence URL (e.g., https://confluence.example.com/display/SPACE/Page+Title)",
                },
              },
              required: ["url"],
            } as any,
          },
          {
            name: "confluence_search_space",
            description: "Search for pages within a specific Confluence space. More targeted than general search when you know the space.",
            inputSchema: {
              type: "object",
              properties: {
                query: {
                  type: "string",
                  description: "Search query for pages within the space",
                },
                space_key: {
                  type: "string",
                  description: "Confluence space key (e.g., 'CNXT', 'DEV', 'PROJ')",
                },
                limit: {
                  type: "number",
                  description: "Maximum number of results to return (default: 10)",
                  default: 10,
                },
              },
              required: ["query", "space_key"],
            } as any,
          }
        );
      }

      console.error(`[MCP] Returning ${tools.length} tools:`, tools.map(t => t.name).join(", "));
      return { tools };
    });

    this.server.setRequestHandler(CallToolRequestSchema, async (request) => {
      console.error(`[MCP] Tool called: ${request.params.name}`);
      console.error(`[MCP] Arguments:`, JSON.stringify(request.params.arguments, null, 2));
      
      switch (request.params.name) {
        case "get_current_time": {
          try {
            const args = GetTimeArgsSchema.parse(request.params.arguments);
            const timezone = args.timezone || "UTC";
            console.error(`[MCP] Getting time for timezone: ${timezone}`);
            
            const now = new Date();
            const timeString = now.toLocaleString("en-US", {
              timeZone: timezone,
              timeZoneName: "short",
            });

            const result = `Current time in ${timezone}: ${timeString}`;
            console.error(`[MCP] Time result: ${result}`);

            return {
              content: [
                {
                  type: "text",
                  text: result,
                },
              ],
            };
          } catch (error) {
            console.error(`[MCP] Time tool error:`, error);
            throw new McpError(
              ErrorCode.InvalidParams,
              `Invalid arguments: ${error}`
            );
          }
        }

        case "calculate": {
          try {
            const args = CalculateArgsSchema.parse(request.params.arguments);
            console.error(`[MCP] Calculating expression: ${args.expression}`);
            
            // Simple safe math evaluation (only basic operations)
            const expression = args.expression.replace(/[^0-9+\-*/().]/g, '');
            if (!expression) {
              throw new Error("Invalid mathematical expression");
            }
            
            const result = Function(`"use strict"; return (${expression})`)();
            const resultText = `${args.expression} = ${result}`;
            console.error(`[MCP] Calculation result: ${resultText}`);
            
            return {
              content: [
                {
                  type: "text",
                  text: resultText,
                },
              ],
            };
          } catch (error) {
            console.error(`[MCP] Calculate tool error:`, error);
            throw new McpError(
              ErrorCode.InvalidParams,
              `Calculation error: ${error}`
            );
          }
        }

        case "file_stats": {
          try {
            const args = FileStatsArgsSchema.parse(request.params.arguments);
            const filePath = path.resolve(args.path);
            console.error(`[MCP] Getting file stats for: ${filePath}`);
            
            if (!fs.existsSync(filePath)) {
              throw new Error("File or directory does not exist");
            }
            
            const stats = fs.statSync(filePath);
            const isDirectory = stats.isDirectory();
            
            let info = `Path: ${filePath}\n`;
            info += `Type: ${isDirectory ? "Directory" : "File"}\n`;
            info += `Size: ${stats.size} bytes\n`;
            info += `Created: ${stats.birthtime.toISOString()}\n`;
            info += `Modified: ${stats.mtime.toISOString()}\n`;
            info += `Accessed: ${stats.atime.toISOString()}\n`;
            
            if (isDirectory) {
              const files = fs.readdirSync(filePath);
              info += `Contents: ${files.length} items\n`;
              info += `Items: ${files.slice(0, 10).join(", ")}${files.length > 10 ? "..." : ""}`;
            }
            
            console.error(`[MCP] File stats result: ${info.split('\n')[0]}...`);
            
            return {
              content: [
                {
                  type: "text",
                  text: info,
                },
              ],
            };
          } catch (error) {
            console.error(`[MCP] File stats tool error:`, error);
            throw new McpError(
              ErrorCode.InvalidParams,
              `File stats error: ${error}`
            );
          }
        }

        case "system_info": {
          try {
            console.error(`[MCP] Getting system information`);
            const info = `System Information:
Platform: ${os.platform()}
Architecture: ${os.arch()}
OS Release: ${os.release()}
Hostname: ${os.hostname()}
CPU Count: ${os.cpus().length}
Total Memory: ${(os.totalmem() / 1024 / 1024 / 1024).toFixed(2)} GB
Free Memory: ${(os.freemem() / 1024 / 1024 / 1024).toFixed(2)} GB
Uptime: ${(os.uptime() / 3600).toFixed(2)} hours
Node.js Version: ${process.version}`;

            console.error(`[MCP] System info result: Platform ${os.platform()}, ${os.cpus().length} CPUs`);

            return {
              content: [
                {
                  type: "text",
                  text: info,
                },
              ],
            };
          } catch (error) {
            console.error(`[MCP] System info tool error:`, error);
            throw new McpError(
              ErrorCode.InternalError,
              `System info error: ${error}`
            );
          }
        }

        case "jira_search": {
          if (!this.jiraConnector) {
            throw new McpError(
              ErrorCode.MethodNotFound,
              "Jira connector not available. Please check JIRA_URL and JIRA_PERSONAL_TOKEN environment variables."
            );
          }

          try {
            const rawArgs = request.params.arguments as any;
            console.error(`[MCP] Raw Jira search arguments: ${JSON.stringify(rawArgs)}`);

            // Parameter normalization - handle different input formats
            let userQuery: string | undefined = rawArgs.userQuery || rawArgs.query;
            let maxResults: number = rawArgs.maxResults || 20;

            if (!userQuery || userQuery.trim() === '') {
              const errorMsg = `Missing required parameter: supply 'userQuery' or 'query' (string). Received: ${JSON.stringify(rawArgs)}`;
              console.error(`[MCP] Validation failed: ${errorMsg}`);
              throw new McpError(ErrorCode.InvalidParams, errorMsg);
            }

            userQuery = userQuery.trim();
            console.error(`[MCP] Jira search query: "${userQuery}"`);

            const searchResult = await this.jiraConnector.searchIssues(
              userQuery,
              maxResults
            );

            const response = this.formatJiraSearchResults(searchResult, userQuery);
            console.error(`[MCP] Jira search completed: ${searchResult.issues.length} issues found`);

            return {
              content: [
                {
                  type: "text",
                  text: response,
                },
              ],
            };
          } catch (error) {
            console.error(`[MCP] Jira search error:`, error);
            throw new McpError(
              ErrorCode.InvalidParams,
              `Jira search error: ${error}`
            );
          }
        }

        case "jira_get_issue": {
          if (!this.jiraConnector) {
            throw new McpError(
              ErrorCode.MethodNotFound,
              "Jira connector not available. Please check JIRA_URL and JIRA_PERSONAL_TOKEN environment variables."
            );
          }

          try {
            const rawArgs = request.params.arguments as any;
            console.error(`[MCP] Raw Jira get issue arguments: ${JSON.stringify(rawArgs)}`);

            // Parameter normalization - handle different input formats
            let issueKey: string | undefined = rawArgs.issueKey || rawArgs.key;

            if (!issueKey || issueKey.trim() === '') {
              const errorMsg = `Missing required parameter: supply 'issueKey' or 'key' (string). Received: ${JSON.stringify(rawArgs)}`;
              console.error(`[MCP] Validation failed: ${errorMsg}`);
              throw new McpError(ErrorCode.InvalidParams, errorMsg);
            }

            issueKey = issueKey.trim();
            console.error(`[MCP] Getting Jira issue: ${issueKey}`);

            const issue = await this.jiraConnector.getIssue(issueKey);
            const response = this.formatJiraIssue(issue);
            console.error(`[MCP] Jira issue retrieved: ${issue.key}`);

            return {
              content: [
                {
                  type: "text",
                  text: response,
                },
              ],
            };
          } catch (error) {
            console.error(`[MCP] Jira get issue error:`, error);
            throw new McpError(
              ErrorCode.InvalidParams,
              `Jira get issue error: ${error}`
            );
          }
        }

        case "jira_debug_fields": {
          if (!this.jiraConnector) {
            throw new McpError(
              ErrorCode.MethodNotFound,
              "Jira connector not available. Please check JIRA_URL and JIRA_PERSONAL_TOKEN environment variables."
            );
          }

          try {
            const rawArgs = request.params.arguments as any;
            console.error(`[MCP] Raw Jira debug fields arguments: ${JSON.stringify(rawArgs)}`);

            let issueKey: string = rawArgs.issueKey;

            if (!issueKey || issueKey.trim() === '') {
              const errorMsg = `Missing required parameter: 'issueKey' (string). Received: ${JSON.stringify(rawArgs)}`;
              console.error(`[MCP] Validation failed: ${errorMsg}`);
              throw new McpError(ErrorCode.InvalidParams, errorMsg);
            }

            issueKey = issueKey.trim();
            console.error(`[MCP] Debugging Jira fields for issue: ${issueKey}`);

            // Call the debug method (we'll add this to JiraConnector)
            const debugInfo = await this.jiraConnector.debugIssueFields(issueKey);
            
            return {
              content: [
                {
                  type: "text",
                  text: debugInfo,
                },
              ],
            };
          } catch (error) {
            console.error(`[MCP] Jira debug fields error:`, error);
            throw new McpError(
              ErrorCode.InvalidParams,
              `Jira debug fields error: ${error}`
            );
          }
        }

        case "jira_get_context": {
          if (!this.jiraConnector) {
            throw new McpError(
              ErrorCode.MethodNotFound,
              "Jira connector not available. Please check JIRA_URL and JIRA_PERSONAL_TOKEN environment variables."
            );
          }

          try {
            const rawArgs = request.params.arguments as any;
            console.error(`[MCP] Raw Jira get context arguments: ${JSON.stringify(rawArgs)}`);

            const searchTerm: string | undefined = rawArgs.searchTerm;
            console.error(`[MCP] Getting Jira context${searchTerm ? ` with search: "${searchTerm}"` : ''}`);

            let response = "Recent Jira Context\n\n";
            
            // Get cached issues
            const cachedIssues = this.jiraConnector.getCachedIssues();
            
            if (cachedIssues.length === 0) {
              response += "No recent Jira issues in cache. Retrieve some issues first using jira_get_issue.\n";
            } else {
              response += `=== Recently Accessed Issues (${cachedIssues.length}) ===\n`;
              cachedIssues.forEach(({ issueKey, issue, age }) => {
                response += `\n${issueKey}: ${issue.summary}\n`;
                response += `  Status: ${issue.status} | Type: ${issue.issueType} | Updated: ${age}\n`;
                if (issue.comments && issue.comments.length > 0) {
                  response += `  Comments: ${issue.comments.length}\n`;
                }
              });
              
              // If search term provided, search comments
              if (searchTerm && searchTerm.trim()) {
                response += `\n=== Comment Search Results for "${searchTerm}" ===\n`;
                const commentResults = this.jiraConnector.searchCachedComments(searchTerm.trim());
                
                if (commentResults.length === 0) {
                  response += `No comments found containing "${searchTerm}"\n`;
                } else {
                  commentResults.forEach(({ issueKey, comments }) => {
                    response += `\n${issueKey}:\n`;
                    comments.forEach(comment => {
                      const snippet = comment.body.length > 150 
                        ? comment.body.substring(0, 150) + "..."
                        : comment.body;
                      response += `  • ${comment.author}: ${snippet}\n`;
                    });
                  });
                }
              }
            }
            
            return {
              content: [
                {
                  type: "text",
                  text: response,
                },
              ],
            };
          } catch (error) {
            console.error(`[MCP] Jira get context error:`, error);
            throw new McpError(
              ErrorCode.InvalidParams,
              `Jira get context error: ${error}`
            );
          }
        }

        case "confluence_debug": {
          if (!this.confluenceConnector) {
            throw new McpError(
              ErrorCode.MethodNotFound,
              "Confluence connector not available. Please check CONFLUENCE_URL and CONFLUENCE_PERSONAL_TOKEN environment variables."
            );
          }

          try {
            console.error(`[MCP] Running Confluence debug`);

            const debugInfo = await this.confluenceConnector.debugConnection();
            
            return {
              content: [
                {
                  type: "text",
                  text: debugInfo,
                },
              ],
            };
          } catch (error) {
            console.error(`[MCP] Confluence debug error:`, error);
            throw new McpError(
              ErrorCode.InvalidParams,
              `Confluence debug error: ${error}`
            );
          }
        }

        case "confluence_search": {
          if (!this.confluenceConnector) {
            throw new McpError(
              ErrorCode.MethodNotFound,
              "Confluence connector not available. Please check CONFLUENCE_URL and CONFLUENCE_PERSONAL_TOKEN environment variables."
            );
          }

          try {
            const rawArgs = request.params.arguments as any;
            console.error(`[MCP] Raw Confluence search arguments: ${JSON.stringify(rawArgs)}`);

            // Parameter normalization - handle different input formats
            let userQuery: string | undefined = rawArgs.userQuery || rawArgs.query;
            let maxResults: number = rawArgs.maxResults || 20;
            let spaceKey: string | undefined = rawArgs.spaceKey;

            if (!userQuery || userQuery.trim() === '') {
              const errorMsg = `Missing required parameter: supply 'userQuery' or 'query' (string). Received: ${JSON.stringify(rawArgs)}`;
              console.error(`[MCP] Validation failed: ${errorMsg}`);
              throw new McpError(ErrorCode.InvalidParams, errorMsg);
            }

            userQuery = userQuery.trim();
            console.error(`[MCP] Confluence search query: "${userQuery}"`);

            const searchResult = await this.confluenceConnector.searchWithNaturalLanguage(
              userQuery,
              maxResults
            );

            const response = this.formatConfluenceSearchResults(searchResult, userQuery);
            console.error(`[MCP] Confluence search completed: ${searchResult.pages.length} pages found`);

            return {
              content: [
                {
                  type: "text",
                  text: response,
                },
              ],
            };
          } catch (error) {
            console.error(`[MCP] Confluence search error:`, error);
            throw new McpError(
              ErrorCode.InvalidParams,
              `Confluence search error: ${error}`
            );
          }
        }

        case "confluence_get_page": {
          if (!this.confluenceConnector) {
            throw new McpError(
              ErrorCode.MethodNotFound,
              "Confluence connector not available. Please check CONFLUENCE_URL and CONFLUENCE_PERSONAL_TOKEN environment variables."
            );
          }

          try {
            const args = ConfluencePageArgsSchema.parse(request.params.arguments);
            console.error(`[MCP] Getting Confluence page: ${args.pageId}`);

            const page = await this.confluenceConnector.getPage(args.pageId);
            const response = this.formatConfluencePage(page);
            console.error(`[MCP] Confluence page retrieved: ${page.title}`);

            return {
              content: [
                {
                  type: "text",
                  text: response,
                },
              ],
            };
          } catch (error) {
            console.error(`[MCP] Confluence get page error:`, error);
            throw new McpError(
              ErrorCode.InvalidParams,
              `Confluence get page error: ${error}`
            );
          }
        }

        case "confluence_get_from_url": {
          if (!this.confluenceConnector) {
            throw new McpError(
              ErrorCode.MethodNotFound,
              "Confluence connector not available. Please check CONFLUENCE_URL and CONFLUENCE_PERSONAL_TOKEN environment variables."
            );
          }

          try {
            const rawArgs = request.params.arguments as any;
            console.error(`[MCP] Raw Confluence URL arguments: ${JSON.stringify(rawArgs)}`);

            const url: string = rawArgs.url;

            if (!url || url.trim() === '') {
              const errorMsg = `Missing required parameter: supply 'url' (string). Received: ${JSON.stringify(rawArgs)}`;
              console.error(`[MCP] Validation failed: ${errorMsg}`);
              throw new McpError(ErrorCode.InvalidParams, errorMsg);
            }

            console.error(`[MCP] Getting Confluence page from URL: "${url}"`);

            const page = await this.confluenceConnector.getPageFromUrl(url.trim());
            
            if (!page) {
              return {
                content: [
                  {
                    type: "text",
                    text: `Could not find or access page from URL: ${url}

**Possible reasons:**
- The page doesn't exist or has been moved
- You don't have access permissions to this page
- The page title in the URL doesn't match exactly

**What was attempted:**
- Extracted space: ${url.match(/\/display\/([^\/]+)\//)?.[1] || 'unknown'}
- Extracted title: ${url.match(/\/display\/[^\/]+\/([^#?]+)/)?.[1]?.replace(/\+/g, ' ') || 'unknown'}
- Multiple search strategies in that space

**Try these alternatives:**
1. Search the space directly: "@mcp search in ${url.match(/\/display\/([^\/]+)\//)?.[1] || 'CNXT'} space for Hindawi VOA flow"
2. Use general search: "@mcp search Confluence for Hindawi and VOA flow"
3. Ask someone with access to share the correct page title

**Supported URL formats:**
- /display/SPACEKEY/Page+Title
- pageId=123456`,
                  },
                ],
              };
            }

            const response = this.formatConfluencePage(page);
            console.error(`[MCP] Confluence page retrieved successfully: ${page.title}`);

            return {
              content: [
                {
                  type: "text",
                  text: response,
                },
              ],
            };
          } catch (error) {
            console.error(`[MCP] Confluence get from URL error:`, error);
            throw new McpError(
              ErrorCode.InvalidParams,
              `Confluence get from URL error: ${error}`
            );
          }
        }

        case "confluence_search_space": {
          if (!this.confluenceConnector) {
            throw new McpError(
              ErrorCode.MethodNotFound,
              "Confluence connector not available. Please check CONFLUENCE_URL and CONFLUENCE_PERSONAL_TOKEN environment variables."
            );
          }

          try {
            const rawArgs = request.params.arguments as any;
            console.error(`[MCP] Raw Confluence space search arguments: ${JSON.stringify(rawArgs)}`);

            const query: string = rawArgs.query;
            const spaceKey: string = rawArgs.space_key || rawArgs.spaceKey;
            const limit: number = rawArgs.limit || 10;

            if (!query || query.trim() === '' || !spaceKey || spaceKey.trim() === '') {
              const errorMsg = `Missing required parameters: supply 'query' and 'space_key' (strings). Received: ${JSON.stringify(rawArgs)}`;
              console.error(`[MCP] Validation failed: ${errorMsg}`);
              throw new McpError(ErrorCode.InvalidParams, errorMsg);
            }

            console.error(`[MCP] Searching space "${spaceKey}" for: "${query}"`);

            const searchResult = await this.confluenceConnector.searchInSpace(query.trim(), spaceKey.trim(), limit);
            
            if (searchResult.pages.length === 0) {
              return {
                content: [
                  {
                    type: "text",
                    text: `No pages found in space "${spaceKey}" matching query: "${query}"`,
                  },
                ],
              };
            }

            const response = this.formatConfluenceSearchResults(searchResult, `${query} (in space ${spaceKey})`);
            console.error(`[MCP] Confluence space search completed: ${searchResult.pages.length} pages found`);

            return {
              content: [
                {
                  type: "text",
                  text: response,
                },
              ],
            };
          } catch (error) {
            console.error(`[MCP] Confluence space search error:`, error);
            throw new McpError(
              ErrorCode.InvalidParams,
              `Confluence space search error: ${error}`
            );
          }
        }

        default:
          console.error(`[MCP] Unknown tool requested: ${request.params.name}`);
          throw new McpError(
            ErrorCode.MethodNotFound,
            `Unknown tool: ${request.params.name}`
          );
      }
    });
  }

  /**
   * Format Jira search results with comprehensive information for display
   */
  private formatJiraSearchResults(searchResult: any, userQuery: string): string {
    const { issues, total } = searchResult;
    
    let response = `Jira Search Results for: "${userQuery}"\n`;
    response += `Found ${issues.length} of ${total} total issues\n\n`;

    if (issues.length === 0) {
      response += "No issues found matching your query.";
      return response;
    }

    issues.forEach((issue: any, index: number) => {
      response += `${index + 1}. ${issue.key}: ${issue.summary}\n`;
      response += `   Status: ${issue.status} | Priority: ${issue.priority} | Type: ${issue.issueType}\n`;
      response += `   Assignee: ${issue.assignee} | Project: ${issue.project}\n`;
      
      // Show epic information if available
      if (issue.epicLink || issue.epicName) {
        const epicInfo = issue.epicName || issue.epicLink;
        response += `   Epic: ${epicInfo}\n`;
      }
      
      // Show sprint information if available
      if (issue.sprint) {
        response += `   Sprint: ${issue.sprint}\n`;
      }
      
      // Show story points if available
      if (issue.storyPoints !== undefined) {
        response += `   Story Points: ${issue.storyPoints}\n`;
      }
      
      // Show comment count if available
      if (issue.comments && issue.comments.length > 0) {
        response += `   Comments: ${issue.comments.length}\n`;
      }
      
      response += `   Updated: ${new Date(issue.updated).toLocaleDateString()}\n`;
      
      // Show truncated description if available
      if (issue.description && issue.description.length > 0) {
        const truncatedDesc = issue.description.length > 200 
          ? issue.description.substring(0, 200) + "..."
          : issue.description;
        response += `   Description: ${truncatedDesc}\n`;
      }
      response += '\n';
    });

    return response;
  }

  /**
   * Format a single Jira issue with comprehensive details for display
   */
  private formatJiraIssue(issue: any): string {
    let response = `Jira Issue Details\n\n`;
    
    // Basic issue information
    response += `Key: ${issue.key}\n`;
    response += `Summary: ${issue.summary}\n`;
    response += `Status: ${issue.status}\n`;
    response += `Priority: ${issue.priority}\n`;
    response += `Issue Type: ${issue.issueType}\n`;
    response += `Assignee: ${issue.assignee}\n`;
    response += `Reporter: ${issue.reporter}\n`;
    response += `Project: ${issue.project}\n`;
    
    // Epic information (if available)
    if (issue.epicLink || issue.epicName) {
      response += `\n--- Epic Information ---\n`;
      if (issue.epicLink) {
        response += `Epic Link: ${issue.epicLink}\n`;
      }
      if (issue.epicName) {
        response += `Epic Name: ${issue.epicName}\n`;
      }
    }
    
    // Sprint and Agile information
    if (issue.sprint) {
      response += `Sprint: ${issue.sprint}\n`;
    }
    
    if (issue.storyPoints !== undefined) {
      response += `Story Points: ${issue.storyPoints}\n`;
    }
    
    // Components and versions
    if (issue.components && issue.components.length > 0) {
      response += `Components: ${issue.components.join(', ')}\n`;
    }
    
    if (issue.fixVersions && issue.fixVersions.length > 0) {
      response += `Fix Versions: ${issue.fixVersions.join(', ')}\n`;
    }
    
    // Resolution status
    if (issue.resolution) {
      response += `Resolution: ${issue.resolution}\n`;
    }
    
    // Dates
    response += `\n--- Timeline ---\n`;
    response += `Created: ${new Date(issue.created).toLocaleDateString()}\n`;
    response += `Updated: ${new Date(issue.updated).toLocaleDateString()}\n`;
    
    // Labels
    if (issue.labels && issue.labels.length > 0) {
      response += `\nLabels: ${issue.labels.join(', ')}\n`;
    }
    
    // Description (truncated if too long)
    if (issue.description && issue.description.length > 0) {
      response += `\n--- Description ---\n`;
      // Truncate very long descriptions to keep response manageable
      const truncatedDescription = issue.description.length > 500 
        ? issue.description.substring(0, 500) + "... (truncated)"
        : issue.description;
      response += `${truncatedDescription}\n`;
    }

    // Comments section
    if (issue.comments && issue.comments.length > 0) {
      response += `\n--- Comments (${issue.comments.length}) ---\n`;
      
      // Show the most recent 5 comments to keep response manageable
      const recentComments = issue.comments.slice(-5);
      
      recentComments.forEach((comment: any, index: number) => {
        const commentDate = new Date(comment.created).toLocaleDateString();
        const commentTime = new Date(comment.created).toLocaleTimeString();
        
        response += `\n${index + 1}. ${comment.author} (${commentDate} ${commentTime}):\n`;
        
        // Truncate very long comments
        const truncatedComment = comment.body.length > 300 
          ? comment.body.substring(0, 300) + "... (truncated)"
          : comment.body;
        
        response += `   ${truncatedComment}\n`;
      });
      
      if (issue.comments.length > 5) {
        response += `\n... and ${issue.comments.length - 5} more comments\n`;
      }
    } else {
      response += `\n--- Comments ---\n`;
      response += `No comments found for this issue.\n`;
    }

    return response;
  }

  /**
   * Format Confluence search results for display
   */
  private formatConfluenceSearchResults(searchResult: any, userQuery: string): string {
    const { pages, total } = searchResult;
    
    let response = `Confluence Search Results for: "${userQuery}"\n`;
    response += `Found ${pages.length} of ${total} total pages\n\n`;

    if (pages.length === 0) {
      response += "No pages found matching your query.";
      return response;
    }

    pages.forEach((page: any, index: number) => {
      response += `${index + 1}. ${page.title}\n`;
      response += `   Space: ${page.space.name} (${page.space.key})\n`;
      response += `   Status: ${page.status} | Type: ${page.type}\n`;
      response += `   Author: ${page.author} | Version: ${page.version}\n`;
      response += `   Updated: ${new Date(page.updated).toLocaleDateString()}\n`;
      response += `   URL: ${page.url}\n`;
      
      if (page.excerpt && page.excerpt.length > 0) {
        const truncatedExcerpt = page.excerpt.length > 300 
          ? page.excerpt.substring(0, 300) + "..."
          : page.excerpt;
        response += `   Excerpt: ${truncatedExcerpt.replace(/<[^>]*>/g, '')}\n`;
      }
      response += '\n';
    });

    return response;
  }

  /**
   * Format a single Confluence page for display
   */
  private formatConfluencePage(page: any): string {
    let response = `Confluence Page Details\n\n`;
    response += `Title: ${page.title}\n`;
    response += `Space: ${page.space.name} (${page.space.key})\n`;
    response += `Status: ${page.status}\n`;
    response += `Type: ${page.type}\n`;
    response += `Author: ${page.author}\n`;
    response += `Version: ${page.version}\n`;
    response += `Created: ${new Date(page.created).toLocaleDateString()}\n`;
    response += `Updated: ${new Date(page.updated).toLocaleDateString()}\n`;
    response += `URL: ${page.url}\n\n`;
    
    if (page.content && page.content.length > 0) {
      // Strip HTML tags and limit content length
      const textContent = page.content.replace(/<[^>]*>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      
      const truncatedContent = textContent.length > 2000 
        ? textContent.substring(0, 2000) + "...\n\n[Content truncated - visit the URL for full content]"
        : textContent;
      
      response += `Content:\n${truncatedContent}\n`;
    }

    return response;
  }

  async run(): Promise<void> {
    const transport = new StdioServerTransport();
    console.error("[MCP] Starting TestMCP Server...");
    
    const availableTools = ["get_current_time", "calculate", "file_stats", "system_info"];
    if (this.jiraConnector) {
      availableTools.push("jira_search", "jira_get_issue");
    }
    if (this.confluenceConnector) {
      availableTools.push("confluence_search", "confluence_get_page");
    }
    
    console.error(`[MCP] Available tools: ${availableTools.join(", ")}`);
    await this.server.connect(transport);
    console.error("[MCP] TestMCP Server running on stdio - Ready for connections!");
  }
}

const server = new TestMCPServer();
server.run().catch(console.error);
