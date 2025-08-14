import * as vscode from 'vscode';
import * as path from 'path';
import { spawn, ChildProcess } from 'child_process';

/**
 * Universal MCP Connector - Dynamically discovers and connects to any MCP server
 * 
 * This extension:
 * 1. Discovers MCP servers from configuration
 * 2. Establishes real MCP protocol connections
 * 3. Dynamically discovers available tools from each server
 * 4. Registers discovered tools with VS Code's language model API
 * 5. Routes tool calls to the appropriate MCP server
 */

interface McpServerConfig {
	id: string;
	name: string;
	command: string;
	args: string[];
	cwd?: string;
	env?: Record<string, string>;
}

interface McpTool {
	name: string;
	description: string;
	inputSchema: any;
	serverId: string;
}

interface McpServerConnection {
	config: McpServerConfig;
	process: ChildProcess;
	isConnected: boolean;
	tools: McpTool[];
}

class UniversalMcpConnector {
	private connections = new Map<string, McpServerConnection>();
	private registeredTools = new Map<string, vscode.Disposable>();
	private context: vscode.ExtensionContext;

	constructor(context: vscode.ExtensionContext) {
		this.context = context;
	}

	/**
	 * Discover MCP servers from various sources:
	 * 1. User configuration (settings.json)
	 * 2. Workspace configuration
	 * 3. Known server locations
	 */
	async discoverMcpServers(): Promise<McpServerConfig[]> {
		const servers: McpServerConfig[] = [];

		// Get servers from VS Code settings
		const config = vscode.workspace.getConfiguration('mcpConnector');
		const userServers = config.get<McpServerConfig[]>('servers', []);
		servers.push(...userServers);

		// Add TestMCP server if it exists (for backward compatibility)
		const testMcpPath = 'C:\\Users\\tudugampal\\Downloads\\SampleMCP\\testmcp';
		const testMcpIndexPath = path.join(testMcpPath, 'build', 'index.js');
		
		try {
			// Check if TestMCP exists
			await vscode.workspace.fs.stat(vscode.Uri.file(testMcpIndexPath));
			servers.push({
				id: 'testmcp',
				name: 'TestMCP Server with Jira & Confluence',
				command: 'node',
				args: [testMcpIndexPath],
				cwd: testMcpPath,
				env: {
					// Pass environment variables for Jira and Confluence
					CONFLUENCE_URL: process.env.CONFLUENCE_URL || '',
					CONFLUENCE_PERSONAL_TOKEN: process.env.CONFLUENCE_PERSONAL_TOKEN || '',
					JIRA_URL: process.env.JIRA_URL || '',
					JIRA_PERSONAL_TOKEN: process.env.JIRA_PERSONAL_TOKEN || ''
				}
			});
		} catch {
			// TestMCP not found, skip
		}

		// TODO: Scan workspace for MCP server configurations
		// TODO: Check common MCP server locations

		return servers;
	}

	/**
	 * Connect to an MCP server and discover its tools
	 */
	async connectToMcpServer(config: McpServerConfig): Promise<McpServerConnection | null> {
		try {
			console.log(`🔌 Connecting to MCP server: ${config.name}`);

			// Spawn the MCP server process
			const serverProcess = spawn(config.command, config.args, {
				cwd: config.cwd,
				env: { ...process.env, ...config.env },
				stdio: ['pipe', 'pipe', 'pipe']
			});

			const connection: McpServerConnection = {
				config,
				process: serverProcess,
				isConnected: false,
				tools: []
			};

			// Set up MCP protocol communication
			await this.initializeMcpConnection(connection);

			if (connection.isConnected) {
				// Discover tools from this server
				await this.discoverToolsFromServer(connection);
				
				this.connections.set(config.id, connection);
				console.log(`✅ Connected to ${config.name}, found ${connection.tools.length} tools`);
				
				return connection;
			}

			return null;
		} catch (error) {
			console.error(`❌ Failed to connect to ${config.name}:`, error);
			return null;
		}
	}

	/**
	 * Initialize MCP protocol connection
	 */
	private async initializeMcpConnection(connection: McpServerConnection): Promise<void> {
		return new Promise((resolve, reject) => {
			const timeout = setTimeout(() => {
				reject(new Error('MCP initialization timeout'));
			}, 5000);

			// Send MCP initialize message
			const initMessage = {
				jsonrpc: '2.0',
				id: 1,
				method: 'initialize',
				params: {
					protocolVersion: '2024-11-05',
					capabilities: {
						tools: {}
					},
					clientInfo: {
						name: 'VSCode MCP Connector',
						version: '1.0.0'
					}
				}
			};

			let responseBuffer = '';

			connection.process.stdout?.on('data', (data) => {
				responseBuffer += data.toString();
				
				// Try to parse complete JSON messages
				const lines = responseBuffer.split('\n');
				responseBuffer = lines.pop() || ''; // Keep incomplete line

				for (const line of lines) {
					if (line.trim()) {
						try {
							const message = JSON.parse(line.trim());
							if (message.id === 1 && message.result) {
								// Successfully initialized
								connection.isConnected = true;
								clearTimeout(timeout);
								resolve();
								return;
							}
						} catch (e) {
							// Ignore parse errors for partial messages
						}
					}
				}
			});

			connection.process.stderr?.on('data', (data) => {
				console.log(`MCP ${connection.config.name} stderr:`, data.toString());
			});

			// Send initialization message
			const message = JSON.stringify(initMessage) + '\n';
			connection.process.stdin?.write(message);
		});
	}

	/**
	 * Discover tools available on an MCP server
	 */
	private async discoverToolsFromServer(connection: McpServerConnection): Promise<void> {
		return new Promise((resolve, reject) => {
			const timeout = setTimeout(() => {
				reject(new Error('Tool discovery timeout'));
			}, 5000);

			// Send tools/list request
			const listToolsMessage = {
				jsonrpc: '2.0',
				id: 2,
				method: 'tools/list',
				params: {}
			};

			let responseBuffer = '';

			const dataHandler = (data: Buffer) => {
				responseBuffer += data.toString();
				
				const lines = responseBuffer.split('\n');
				responseBuffer = lines.pop() || '';

				for (const line of lines) {
					if (line.trim()) {
						try {
							const message = JSON.parse(line.trim());
							if (message.id === 2 && message.result && message.result.tools) {
								// Got tools list
								connection.tools = message.result.tools.map((tool: any) => ({
									name: tool.name,
									description: tool.description || `Tool: ${tool.name}`,
									inputSchema: tool.inputSchema || {},
									serverId: connection.config.id
								}));

								clearTimeout(timeout);
								connection.process.stdout?.off('data', dataHandler);
								resolve();
								return;
							}
						} catch (e) {
							// Ignore parse errors
						}
					}
				}
			};

			connection.process.stdout?.on('data', dataHandler);

			// Send tools list request
			const message = JSON.stringify(listToolsMessage) + '\n';
			connection.process.stdin?.write(message);
		});
	}

	/**
	 * Call a tool on the appropriate MCP server
	 */
	async callMcpTool(toolName: string, parameters: any): Promise<{ content: string }> {
		// Find which server has this tool
		let targetConnection: McpServerConnection | null = null;
		
		for (const connection of this.connections.values()) {
			if (connection.tools.some(tool => tool.name === toolName)) {
				targetConnection = connection;
				break;
			}
		}

		if (!targetConnection) {
			throw new Error(`Tool ${toolName} not found on any connected MCP server`);
		}

		return new Promise((resolve, reject) => {
			const timeout = setTimeout(() => {
				reject(new Error('Tool call timeout'));
			}, 10000);

			// Send tools/call request
			const callMessage = {
				jsonrpc: '2.0',
				id: Date.now(),
				method: 'tools/call',
				params: {
					name: toolName,
					arguments: parameters
				}
			};

			let responseBuffer = '';

			const dataHandler = (data: Buffer) => {
				responseBuffer += data.toString();
				
				const lines = responseBuffer.split('\n');
				responseBuffer = lines.pop() || '';

				for (const line of lines) {
					if (line.trim()) {
						try {
							const message = JSON.parse(line.trim());
							if (message.id === callMessage.id) {
								clearTimeout(timeout);
								targetConnection!.process.stdout?.off('data', dataHandler);

								if (message.result) {
									// Extract content from result
									const content = this.extractContentFromResult(message.result);
									resolve({ content });
								} else if (message.error) {
									reject(new Error(`MCP Error: ${message.error.message}`));
								} else {
									reject(new Error('Invalid MCP response'));
								}
								return;
							}
						} catch (e) {
							// Ignore parse errors
						}
					}
				}
			};

			targetConnection!.process.stdout?.on('data', dataHandler);

			// Send tool call request
			const message = JSON.stringify(callMessage) + '\n';
			targetConnection!.process.stdin?.write(message);
		});
	}

	/**
	 * Extract readable content from MCP tool result
	 */
	private extractContentFromResult(result: any): string {
		if (typeof result === 'string') {
			return result;
		}

		if (result.content) {
			if (Array.isArray(result.content)) {
				return result.content.map((item: any) => 
					typeof item === 'string' ? item : item.text || JSON.stringify(item)
				).join('\n');
			}
			return result.content.toString();
		}

		if (result.text) {
			return result.text;
		}

		return JSON.stringify(result, null, 2);
	}

	/**
	 * Register all discovered tools with VS Code's language model API
	 */
	async registerDiscoveredTools(): Promise<void> {
		// Unregister existing tools
		for (const disposable of this.registeredTools.values()) {
			disposable.dispose();
		}
		this.registeredTools.clear();

		// Register tools from all connected servers
		for (const connection of this.connections.values()) {
			for (const tool of connection.tools) {
				try {
					// Use the correct registerTool API - only name and LanguageModelTool
					const disposable = vscode.lm.registerTool(tool.name, {
						invoke: async (request: vscode.LanguageModelToolInvocationOptions<any>, token: vscode.CancellationToken) => {
							try {
								console.log(`🔧 Calling MCP tool: ${tool.name} with input:`, request.input);
								const result = await this.callMcpTool(tool.name, request.input);
								console.log(`✅ Tool ${tool.name} result:`, result.content);
								return new vscode.LanguageModelToolResult([
									new vscode.LanguageModelTextPart(result.content)
								]);
							} catch (error) {
								console.error(`❌ Error calling tool ${tool.name}:`, error);
								return new vscode.LanguageModelToolResult([
									new vscode.LanguageModelTextPart(`Error calling ${tool.name}: ${error}`)
								]);
							}
						}
					});

					this.registeredTools.set(tool.name, disposable);
					this.context.subscriptions.push(disposable);
					console.log(`✅ Registered tool: ${tool.name}`);
				} catch (error) {
					console.error(`Failed to register tool ${tool.name}:`, error);
				}
			}
		}

		console.log(`✅ Registered ${this.registeredTools.size} tools with VS Code language model API`);
		
		// Log all available tools for debugging
		console.log('📋 All available tools in lm.tools:', vscode.lm.tools.map(t => t.name));
	}

	/**
	 * Get appropriate tags for tools to help with discovery
	 */
	private getToolTags(tool: McpTool): string[] {
		switch (tool.name) {
			case 'get_current_time':
				return ['time', 'datetime', 'timezone', 'clock'];
			case 'calculate':
				return ['math', 'calculation', 'arithmetic', 'numbers'];
			case 'system_info':
				return ['system', 'computer', 'hardware', 'info'];
			case 'file_stats':
				return ['file', 'filesystem', 'directory', 'stats'];
			case 'jira_search':
				return ['jira', 'ticket', 'issue', 'bug', 'task', 'project', 'status', 'assigned'];
			case 'jira_get_issue':
				return ['jira', 'ticket', 'issue', 'details', 'key'];
			case 'confluence_search':
				return ['confluence', 'documentation', 'wiki', 'page', 'guide', 'api', 'docs'];
			case 'confluence_get_page':
				return ['confluence', 'page', 'content', 'documentation'];
			default:
				return ['mcp', 'tool', tool.serverId];
		}
	}

	/**
	 * Enhance tool descriptions for better Copilot understanding
	 */
	private enhanceToolDescription(tool: McpTool): string {
		const baseDescription = tool.description || `Tool: ${tool.name}`;
		
		// Add specific descriptions for common tools to help Copilot understand when to use them
		switch (tool.name) {
			case 'get_current_time':
				return `Get the current time in any timezone. Use this when users ask about time, current time, what time it is, or need timezone information. Perfect for queries like "what time is it in London" or "current time in UTC".`;
			
			case 'calculate':
				return `Perform mathematical calculations including arithmetic, percentages, and expressions. Use this for any math-related queries like "calculate 15% of 250" or "what is 2+2*3".`;
			
			case 'system_info':
				return `Get system information including OS, memory, CPU details. Use this when users ask about system specs, computer information, or hardware details.`;
			
			case 'file_stats':
				return `Get file or directory statistics including size, modification dates, and file counts. Use this when users ask about file information or directory contents.`;
			
			case 'jira_search':
				return `Search Jira for issues, tickets, bugs, and tasks. Use this when users ask about: assigned tickets, project status, bug reports, open issues, recent tickets, high priority items, specific project issues, or any Jira-related queries. Examples: "show my tickets", "find bugs in project XYZ", "high priority issues", "recent tasks assigned to me".`;
			
			case 'jira_get_issue':
				return `Get detailed information about a specific Jira issue by its key. Use this when users provide a Jira ticket number or ask for details about a specific issue. Examples: "show me ABC-123", "details for ticket XYZ-456".`;
			
			case 'confluence_search':
				return `Search Confluence for documentation, guides, and wiki pages. Use this when users ask about: documentation, API guides, user manuals, processes, how-to guides, project documentation, or any content stored in Confluence. Examples: "API documentation", "user guide for X", "how to configure Y", "development processes".`;
			
			case 'confluence_get_page':
				return `Get the full content of a specific Confluence page. Use this when users ask for complete page content or provide a specific page ID. Examples: "show full content of page", "get page details".`;
			
			default:
				return `${baseDescription}. Available via MCP server: ${tool.serverId}`;
		}
	}

	/**
	 * Create proper input schemas for tools
	 */
	private createToolInputSchema(tool: McpTool): any {
		// If the tool already has a schema, use it
		if (tool.inputSchema && Object.keys(tool.inputSchema).length > 0) {
			return tool.inputSchema;
		}

		// Create default schemas for common tools
		switch (tool.name) {
			case 'get_current_time':
				return {
					type: 'object',
					properties: {
						timezone: {
							type: 'string',
							description: 'Timezone name (e.g., "Europe/London", "UTC", "America/New_York")',
							default: 'UTC'
						}
					}
				};
			
			case 'calculate':
				return {
					type: 'object',
					properties: {
						expression: {
							type: 'string',
							description: 'Mathematical expression to calculate (e.g., "15 * 250 / 100", "2+2*3")'
						}
					},
					required: ['expression']
				};
			
			case 'system_info':
				return {
					type: 'object',
					properties: {}
				};
			
			case 'file_stats':
				return {
					type: 'object',
					properties: {
						path: {
							type: 'string',
							description: 'File or directory path to analyze'
						}
					},
					required: ['path']
				};
			
			case 'jira_search':
				return {
					type: 'object',
					properties: {
						userQuery: {
							type: 'string',
							description: 'Natural language question about Jira issues (e.g., "show my assigned tickets", "find bugs in project ABC")'
						},
						maxResults: {
							type: 'number',
							description: 'Maximum number of results to return (default: 20)',
							default: 20
						}
					},
					required: ['userQuery']
				};
			
			case 'jira_get_issue':
				return {
					type: 'object',
					properties: {
						issueKey: {
							type: 'string',
							description: 'Jira issue key (e.g., "ABC-123")'
						}
					},
					required: ['issueKey']
				};
			
			case 'confluence_search':
				return {
					type: 'object',
					properties: {
						userQuery: {
							type: 'string',
							description: 'Natural language question about Confluence content (e.g., "API documentation", "user guides")'
						},
						maxResults: {
							type: 'number',
							description: 'Maximum number of results to return (default: 20)',
							default: 20
						},
						spaceKey: {
							type: 'string',
							description: 'Specific Confluence space key to search in (optional)'
						}
					},
					required: ['userQuery']
				};
			
			case 'confluence_get_page':
				return {
					type: 'object',
					properties: {
						pageId: {
							type: 'string',
							description: 'Confluence page ID'
						}
					},
					required: ['pageId']
				};
			
			default:
				return {
					type: 'object',
					properties: {},
					description: `Input parameters for ${tool.name}`
				};
		}
	}

	/**
	 * Initialize the connector - discover and connect to all MCP servers
	 */
	async initialize(): Promise<void> {
		console.log('🚀 Initializing Universal MCP Connector...');

		// Discover available MCP servers
		const serverConfigs = await this.discoverMcpServers();
		console.log(`📡 Discovered ${serverConfigs.length} MCP servers`);

		// Connect to each server
		const connectionPromises = serverConfigs.map(config => 
			this.connectToMcpServer(config)
		);

		const connections = await Promise.allSettled(connectionPromises);
		const successfulConnections = connections
			.filter((result): result is PromiseFulfilledResult<McpServerConnection> => 
				result.status === 'fulfilled' && result.value !== null
			)
			.map(result => result.value);

		console.log(`✅ Connected to ${successfulConnections.length} MCP servers`);

		// Register all discovered tools
		await this.registerDiscoveredTools();
	}

	/**
	 * Get status of all connections
	 */
	getConnectionStatus(): string {
		const connections = Array.from(this.connections.values());
		const totalTools = connections.reduce((sum, conn) => sum + conn.tools.length, 0);

		return `Connected Servers: ${connections.length}
Available Tools: ${totalTools}

Servers:
${connections.map(conn => 
	`• ${conn.config.name}: ${conn.tools.length} tools (${conn.isConnected ? 'Connected' : 'Disconnected'})`
).join('\n')}

Tools:
${connections.flatMap(conn => 
	conn.tools.map(tool => `• ${tool.name} (${conn.config.name})`)
).join('\n')}`;
	}

	/**
	 * Get the list of registered tool names
	 */
	public getRegisteredTools(): string[] {
		return Array.from(this.registeredTools.keys());
	}

	/**
	 * Cleanup all connections
	 */
	dispose(): void {
		for (const connection of this.connections.values()) {
			connection.process.kill();
		}
		
		for (const disposable of this.registeredTools.values()) {
			disposable.dispose();
		}
	}
}

let globalConnector: UniversalMcpConnector | null = null;

/**
 * Chat request handler for MCP tools
 */
async function handleMcpChatRequest(
	request: vscode.ChatRequest,
	context: vscode.ChatContext,
	stream: vscode.ChatResponseStream,
	token: vscode.CancellationToken
): Promise<vscode.ChatResult> {
	
	if (!globalConnector) {
		stream.markdown('❌ MCP Connector is not initialized.');
		return { metadata: { command: 'error' } };
	}

	// Get all MCP tools registered by our connector
	const mcpToolNames = globalConnector.getRegisteredTools();
	const mcpTools = vscode.lm.tools.filter(tool => mcpToolNames.includes(tool.name));

	if (mcpTools.length === 0) {
		stream.markdown('📭 No MCP tools are currently available.');
		return { metadata: { command: 'no-tools' } };
	}

	stream.markdown(`🔧 **Available MCP Tools:** ${mcpTools.map(t => t.name).join(', ')}\n\n`);

	try {
		// Select a language model - try different vendor names for Claude
		let models = await vscode.lm.selectChatModels({ vendor: 'anthropic' });
		if (models.length === 0) {
			models = await vscode.lm.selectChatModels({ family: 'claude' });
		}
		if (models.length === 0) {
			models = await vscode.lm.selectChatModels({ family: 'sonnet' });
		}
		if (models.length === 0) {
			// Fallback to any available model
			models = await vscode.lm.selectChatModels();
		}
		if (models.length === 0) {
			stream.markdown('❌ No language model available.');
			return { metadata: { command: 'no-model' } };
		}

		// Use the first available model with MCP tools
		const model = models[0];
		stream.markdown(`🤖 **Using model:** ${model.vendor}/${model.family} (${model.name})\n\n`);
		
		const chatRequest = await model.sendRequest(
			[
				vscode.LanguageModelChatMessage.User(request.prompt)
			],
			{
				tools: mcpTools,
				toolMode: vscode.LanguageModelChatToolMode.Auto
			},
			token
		);

		// Stream the response and handle tool calls intelligently
		let hasToolCalls = false;
		const toolResults: { name: string; result: string }[] = [];
		
		for await (const part of chatRequest.stream) {
			if (part instanceof vscode.LanguageModelTextPart) {
				stream.markdown(part.value);
			} else if (part instanceof vscode.LanguageModelToolCallPart) {
				hasToolCalls = true;
				stream.markdown(`\n🛠️ **Using tool:** ${part.name}...\n`);
				
				try {
					const result = await vscode.lm.invokeTool(part.name, {
						toolInvocationToken: request.toolInvocationToken,
						input: part.input
					}, token);
					
					// Extract the tool result content
					let toolContent = '';
					if (result.content && result.content.length > 0) {
						toolContent = result.content.map(part => {
							if (part instanceof vscode.LanguageModelTextPart) {
								return part.value;
							}
							return JSON.stringify(part, null, 2);
						}).join('\n');
					} else {
						toolContent = JSON.stringify(result, null, 2);
					}
					
					toolResults.push({ name: part.name, result: toolContent });
					
				} catch (error) {
					stream.markdown(`❌ **Tool error:** ${error}\n\n`);
					toolResults.push({ name: part.name, result: `Error: ${error}` });
				}
			}
		}
		
		// If tools were called, let the AI provide a natural response based on the results
		if (hasToolCalls && toolResults.length > 0) {
			stream.markdown(`\n---\n\n`);
			
			// Create a comprehensive prompt with tool results
			const toolResultsText = toolResults.map(tr => 
				`Tool "${tr.name}" returned: ${tr.result}`
			).join('\n\n');
			
			const comprehensivePrompt = `Based on the user's request: "${request.prompt}"

Tool results:
${toolResultsText}

Please provide a helpful, natural response using this information. Be conversational and directly answer what the user asked for.`;

			const finalRequest = await model.sendRequest(
				[
					vscode.LanguageModelChatMessage.User(comprehensivePrompt)
				],
				{},
				token
			);
			
			// Stream the AI's natural response
			for await (const finalPart of finalRequest.stream) {
				if (finalPart instanceof vscode.LanguageModelTextPart) {
					stream.markdown(finalPart.value);
				}
			}
		}

		return { metadata: { command: 'success' } };
	} catch (error) {
		stream.markdown(`❌ **Error:** ${error}`);
		return { metadata: { command: 'error' } };
	}
}

export async function activate(context: vscode.ExtensionContext) {
	console.log('🚀 Universal MCP Connector is activating...');

	// Create the universal MCP connector
	globalConnector = new UniversalMcpConnector(context);

	// Initialize connections to all MCP servers
	try {
		await globalConnector.initialize();
		
		// Show success message with tool count
		const status = globalConnector.getConnectionStatus();
		vscode.window.showInformationMessage(
			`🎉 Universal MCP Connector activated! ${globalConnector.getConnectionStatus().split('\n')[1]}`,
			'Show Details'
		).then(selection => {
			if (selection === 'Show Details') {
				vscode.window.showInformationMessage(status, { modal: true });
			}
		});
	} catch (error) {
		console.error('Failed to initialize MCP connector:', error);
		vscode.window.showErrorMessage(`MCP Connector initialization failed: ${error}`);
	}

	// Register Chat Participant for MCP tools
	const mcpChatParticipant = vscode.chat.createChatParticipant('mcpconnector.mcp', handleMcpChatRequest);
	mcpChatParticipant.iconPath = vscode.Uri.file(path.join(context.extensionPath, 'resources', 'mcp-icon.svg'));
	context.subscriptions.push(mcpChatParticipant);

	// Register commands
	const showInfoCommand = vscode.commands.registerCommand('mcpconnector.showInfo', () => {
		if (globalConnector) {
			const status = globalConnector.getConnectionStatus();
			const message = `🔗 **Universal MCP Connector**

**Status:**
${status}

**Features:**
✅ Dynamic MCP server discovery
✅ Real MCP protocol communication  
✅ Automatic tool registration
✅ Universal compatibility with any MCP server

**Usage:**
Tools are automatically available in Copilot Chat!
Just ask questions and the appropriate MCP tools will be used.`;

			vscode.window.showInformationMessage('MCP Connector Status', 'Show Details').then(selection => {
				if (selection === 'Show Details') {
					vscode.window.showInformationMessage(message, { modal: true });
				}
			});
		}
	});

	const testConnectionCommand = vscode.commands.registerCommand('mcpconnector.testConnection', async () => {
		if (globalConnector) {
			const status = globalConnector.getConnectionStatus();
			vscode.window.showInformationMessage(
				`✅ Universal MCP Connector Status:\n\n${status}`,
				'Test in Chat',
				'Refresh Connections'
			).then(async selection => {
				if (selection === 'Test in Chat') {
					vscode.commands.executeCommand('workbench.action.chat.open');
					vscode.window.showInformationMessage('💡 Try asking: "What time is it in London?" or "Calculate 15% of 250"');
				} else if (selection === 'Refresh Connections') {
					try {
						await globalConnector!.initialize();
						vscode.window.showInformationMessage('🔄 MCP connections refreshed!');
					} catch (error) {
						vscode.window.showErrorMessage(`❌ Failed to refresh: ${error}`);
					}
				}
			});
		}
	});

	const addServerCommand = vscode.commands.registerCommand('mcpconnector.addServer', async () => {
		const serverPath = await vscode.window.showInputBox({
			prompt: 'Enter MCP server executable path (e.g., node /path/to/server.js)',
			placeHolder: 'node /path/to/mcp-server.js'
		});

		if (serverPath) {
			// TODO: Parse server path and add to configuration
			// TODO: Reconnect to servers
			vscode.window.showInformationMessage('Feature coming soon: Add server to configuration');
		}
	});

	// Debug command to check registered tools
	const debugToolsCommand = vscode.commands.registerCommand('mcpconnector.debugTools', () => {
		const allTools = vscode.lm.tools;
		const ourTools = globalConnector?.getRegisteredTools() || [];
		
		const message = `🔍 **Tool Registration Debug**

**Total tools in lm.tools:** ${allTools.length}
**Our registered tools:** ${ourTools.length}

**All VS Code tools:**
${allTools.map(t => `• ${t.name}: ${t.description}`).join('\n')}

**Our MCP tools:**
${ourTools.map(t => `• ${t}`).join('\n')}

**Missing from lm.tools:**
${ourTools.filter(t => !allTools.some(vt => vt.name === t)).join(', ')}`;

		vscode.window.showInformationMessage('Tool Debug Info', 'Show Details').then(selection => {
			if (selection === 'Show Details') {
				vscode.window.showInformationMessage(message, { modal: true });
			}
		});
	});

	// Debug command to check available models
	const debugModelsCommand = vscode.commands.registerCommand('mcpconnector.debugModels', async () => {
		try {
			const allModels = await vscode.lm.selectChatModels();
			const anthropicModels = await vscode.lm.selectChatModels({ vendor: 'anthropic' });
			const claudeModels = await vscode.lm.selectChatModels({ family: 'claude' });
			const sonnetModels = await vscode.lm.selectChatModels({ family: 'sonnet' });
			
			const message = `🤖 **Available Language Models**

**All Models (${allModels.length}):**
${allModels.map(m => `• ${m.vendor}/${m.family} - ${m.name} (ID: ${m.id})`).join('\n')}

**Anthropic Models (${anthropicModels.length}):**
${anthropicModels.map(m => `• ${m.vendor}/${m.family} - ${m.name}`).join('\n')}

**Claude Family Models (${claudeModels.length}):**
${claudeModels.map(m => `• ${m.vendor}/${m.family} - ${m.name}`).join('\n')}

**Sonnet Family Models (${sonnetModels.length}):**
${sonnetModels.map(m => `• ${m.vendor}/${m.family} - ${m.name}`).join('\n')}`;

			vscode.window.showInformationMessage('Language Model Debug', 'Show Details').then(selection => {
				if (selection === 'Show Details') {
					vscode.window.showInformationMessage(message, { modal: true });
				}
			});
		} catch (error) {
			vscode.window.showErrorMessage(`Error checking models: ${error}`);
		}
	});

	context.subscriptions.push(showInfoCommand, testConnectionCommand, addServerCommand, debugToolsCommand, debugModelsCommand);

	console.log('✅ Universal MCP Connector activated!');
}

export function deactivate() {
	console.log('🔌 Deactivating Universal MCP Connector...');
	
	if (globalConnector) {
		globalConnector.dispose();
		globalConnector = null;
	}
	
	console.log('✅ Universal MCP Connector deactivated');
}
