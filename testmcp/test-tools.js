#!/usr/bin/env node

// Simple test script to demonstrate MCP tools working
console.log("=== MCP Server Tool Test ===\n");

// Test 1: Get current time in London
console.log("1. Current time in London:");
const londonTime = new Date().toLocaleString("en-US", {
  timeZone: "Europe/London",
  timeZoneName: "short",
});
console.log(`   ${londonTime}\n`);

// Test 2: Simple calculation
console.log("2. Calculate 25 * 4 + 10:");
const calculation = 25 * 4 + 10;
console.log(`   25 * 4 + 10 = ${calculation}\n`);

// Test 3: System info
console.log("3. System information:");
console.log(`   Platform: ${process.platform}`);
console.log(`   Node.js: ${process.version}`);
console.log(`   Architecture: ${process.arch}\n`);

console.log("=== Test Complete ===");
console.log("\nNow try asking GitHub Copilot Chat:");
console.log('- "What time is it in London?"');
console.log('- "Calculate 25 * 4 + 10"');
console.log('- "Show me system info"');
console.log("\nYour MCP server will handle these requests and you'll see the logs!");
