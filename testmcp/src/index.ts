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

class TestMCPServer {
  private server: Server;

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

    this.setupToolHandlers();
    this.setupErrorHandling();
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

        default:
          console.error(`[MCP] Unknown tool requested: ${request.params.name}`);
          throw new McpError(
            ErrorCode.MethodNotFound,
            `Unknown tool: ${request.params.name}`
          );
      }
    });
  }

  async run(): Promise<void> {
    const transport = new StdioServerTransport();
    console.error("[MCP] Starting TestMCP Server...");
    console.error("[MCP] Available tools: get_current_time, calculate, file_stats, system_info");
    await this.server.connect(transport);
    console.error("[MCP] TestMCP Server running on stdio - Ready for connections!");
  }
}

const server = new TestMCPServer();
server.run().catch(console.error);
