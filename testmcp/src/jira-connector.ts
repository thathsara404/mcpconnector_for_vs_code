import fetch from 'node-fetch';

export interface JiraComment {
  id: string;
  author: string;
  body: string;
  created: string;
  updated: string;
}

export interface JiraIssue {
  key: string;
  summary: string;
  description?: string;
  status: string;
  assignee?: string;
  reporter: string;
  created: string;
  updated: string;
  priority: string;
  issueType: string;
  labels: string[];
  project: string;
  epicLink?: string;
  epicName?: string;
  components?: string[];
  fixVersions?: string[];
  sprint?: string;
  storyPoints?: number;
  resolution?: string;
  comments?: JiraComment[];
}

export interface JiraSearchResult {
  issues: JiraIssue[];
  total: number;
  maxResults: number;
  startAt: number;
}

export class JiraConnector {
  private baseUrl: string;
  private token: string;
  private authHeader: string;
  private issueCache: Map<string, { issue: JiraIssue; timestamp: number }> = new Map();
  private cacheExpiryMs: number = 5 * 60 * 1000; // 5 minutes

  constructor(baseUrl: string, token: string) {
    this.baseUrl = baseUrl.replace(/\/$/, ''); // Remove trailing slash
    this.token = token;
    
    // For Jira Cloud with personal access tokens, try Bearer first
    // For API tokens, we might need Basic auth with email:token
    this.authHeader = `Bearer ${this.token}`;
    console.error(`[Jira] Initialized with URL: ${this.baseUrl}`);
    console.error(`[Jira] Using Bearer authentication`);
  }

  /**
   * Check if issue is in cache and still valid
   */
  private getCachedIssue(issueKey: string): JiraIssue | null {
    const cached = this.issueCache.get(issueKey);
    if (cached && (Date.now() - cached.timestamp) < this.cacheExpiryMs) {
      console.error(`[Jira] Using cached data for issue ${issueKey}`);
      return cached.issue;
    }
    if (cached) {
      console.error(`[Jira] Cache expired for issue ${issueKey}, fetching fresh data`);
      this.issueCache.delete(issueKey);
    }
    return null;
  }

  /**
   * Cache issue data
   */
  private cacheIssue(issueKey: string, issue: JiraIssue): void {
    this.issueCache.set(issueKey, {
      issue: issue,
      timestamp: Date.now()
    });
    console.error(`[Jira] Cached data for issue ${issueKey}`);
  }

  /**
   * Clear cache for a specific issue or all issues
   */
  clearCache(issueKey?: string): void {
    if (issueKey) {
      this.issueCache.delete(issueKey);
      console.error(`[Jira] Cleared cache for issue ${issueKey}`);
    } else {
      this.issueCache.clear();
      console.error(`[Jira] Cleared all cached issues`);
    }
  }

  /**
   * Test connection and determine proper auth method
   */
  async testConnection(): Promise<boolean> {
    // First try Bearer authentication
    try {
      const response = await fetch(`${this.baseUrl}/rest/api/2/myself`, {
        method: 'GET',
        headers: {
          'Authorization': this.authHeader,
          'Accept': 'application/json'
        }
      });
      
      if (response.ok) {
        console.error('[Jira] Bearer authentication successful');
        return true;
      }
      
      // If Bearer fails, log the error for debugging
      console.error(`[Jira] Bearer auth failed: ${response.status} ${response.statusText}`);
      
      // Could try Basic auth here if Bearer fails, but for now return false
      return false;
      
    } catch (error) {
      console.error('[Jira] Connection test failed:', error);
      return false;
    }
  }

  /**
   * Search for Jira issues using JQL or natural language query
   */
  async searchIssues(query: string, maxResults: number = 20): Promise<JiraSearchResult> {
    try {
      // If query looks like JQL, use it directly, otherwise convert to basic JQL
      let jql = query;
      if (!this.isJQL(query)) {
        jql = this.convertNaturalLanguageToJQL(query);
      }

      console.error(`[Jira] Searching with JQL: ${jql}`);
      console.error(`[Jira] Using URL: ${this.baseUrl}/rest/api/2/search`);

      const requestBody = {
        jql: jql,
        maxResults: maxResults,
        fields: [
          // Basic fields
          'summary',
          'description', 
          'status',
          'assignee',
          'reporter',
          'created',
          'updated',
          'priority',
          'issuetype',
          'labels',
          'project',
          
          // Extended fields for comprehensive information
          'components',
          'fixVersions',
          'resolution',
          'parent', // For next-gen epic links
          'comment', // Include comments
          
          // Common custom fields (IDs may vary by Jira instance)
          'customfield_10014', // Often Epic Link
          'customfield_10011', // Often Epic Name
          'customfield_10016', // Often Story Points  
          'customfield_10020', // Often Sprint
          'customfield_10008', // Sometimes Epic Link
          'customfield_10009', // Sometimes Epic Link
          'customfield_10010', // Sometimes Epic Link
          'customfield_10012', // Sometimes Epic Link
          'customfield_10013', // Sometimes Epic Link
          'customfield_10015', // Sometimes Epic Link
          'customfield_10003', // Sometimes Epic Link
          'customfield_10004', // Sometimes Epic Link
          'customfield_10005', // Sometimes Epic Link
          'customfield_10006', // Sometimes Epic Link
          'customfield_10007'  // Sometimes Epic Link
        ]
      };

      console.error(`[Jira] Request body: ${JSON.stringify(requestBody, null, 2)}`);

      const response = await fetch(`${this.baseUrl}/rest/api/2/search`, {
        method: 'POST',
        headers: {
          'Authorization': this.authHeader,
          'Content-Type': 'application/json',
          'Accept': 'application/json'
        },
        body: JSON.stringify(requestBody)
      });

      console.error(`[Jira] Response status: ${response.status} ${response.statusText}`);

      if (!response.ok) {
        // Get response body for better error details
        const errorBody = await response.text();
        console.error(`[Jira] Error response body: ${errorBody}`);
        throw new Error(`Jira API error: ${response.status} ${response.statusText}. Body: ${errorBody}`);
      }

      const data = await response.json() as any;
      
      // Map search results with comprehensive field extraction
      const issues: JiraIssue[] = data.issues.map((issue: any) => {
        // Extract epic information (same comprehensive logic as getIssue method)
        let epicLink: string | undefined;
        let epicName: string | undefined;
        
        // Check parent field for next-gen projects
        if (issue.fields.parent) {
          epicLink = issue.fields.parent.key;
          epicName = issue.fields.parent.fields?.summary;
        }
        
        // Check all possible custom fields for epic link (classic projects)
        if (!epicLink) {
          const epicFieldCandidates = [
            'customfield_10014', 'customfield_10008', 'customfield_10009', 'customfield_10010',
            'customfield_10012', 'customfield_10013', 'customfield_10015', 'customfield_10003',
            'customfield_10004', 'customfield_10005', 'customfield_10006', 'customfield_10007'
          ];
          
          for (const fieldId of epicFieldCandidates) {
            const fieldValue = issue.fields[fieldId];
            if (fieldValue) {
              if (typeof fieldValue === 'string' && fieldValue.includes('-')) {
                epicLink = fieldValue;
                break;
              } else if (fieldValue.key) {
                epicLink = fieldValue.key;
                epicName = fieldValue.fields?.summary || fieldValue.summary;
                break;
              }
            }
          }
        }
        
        // If this IS an epic, get epic name
        if (issue.fields.issuetype.name === 'Epic' && issue.fields.customfield_10011) {
          epicName = issue.fields.customfield_10011;
        }

        // Extract sprint information
        let sprintInfo: string | undefined;
        if (issue.fields.customfield_10020 && Array.isArray(issue.fields.customfield_10020)) {
          const activeSprint = issue.fields.customfield_10020.find((sprint: any) => sprint.state === 'ACTIVE');
          if (activeSprint) {
            sprintInfo = activeSprint.name;
          } else if (issue.fields.customfield_10020.length > 0) {
            sprintInfo = issue.fields.customfield_10020[issue.fields.customfield_10020.length - 1].name;
          }
        }

        // Extract story points
        let storyPoints: number | undefined;
        if (issue.fields.customfield_10016 && typeof issue.fields.customfield_10016 === 'number') {
          storyPoints = issue.fields.customfield_10016;
        }

        // Extract comments (for search results, we'll just get the count)
        let comments: JiraComment[] = [];
        if (issue.fields.comment && issue.fields.comment.comments) {
          comments = issue.fields.comment.comments.map((comment: any) => ({
            id: comment.id,
            author: comment.author?.displayName || 'Unknown',
            body: comment.body || '',
            created: comment.created,
            updated: comment.updated
          }));
        }

        return {
          // Basic issue information
          key: issue.key,
          summary: issue.fields.summary,
          description: issue.fields.description || '',
          status: issue.fields.status.name,
          assignee: issue.fields.assignee?.displayName || 'Unassigned',
          reporter: issue.fields.reporter?.displayName || 'Unknown',
          created: issue.fields.created,
          updated: issue.fields.updated,
          priority: issue.fields.priority?.name || 'Unknown',
          issueType: issue.fields.issuetype.name,
          labels: issue.fields.labels || [],
          project: issue.fields.project.name,
          
          // Extended information
          epicLink: epicLink,
          epicName: epicName,
          components: issue.fields.components?.map((comp: any) => comp.name) || [],
          fixVersions: issue.fields.fixVersions?.map((version: any) => version.name) || [],
          sprint: sprintInfo,
          storyPoints: storyPoints,
          resolution: issue.fields.resolution?.name || undefined,
          comments: comments
        };
      });

      return {
        issues,
        total: data.total,
        maxResults: data.maxResults,
        startAt: data.startAt
      };
    } catch (error) {
      console.error('Jira search error:', error);
      throw new Error(`Failed to search Jira issues: ${error}`);
    }
  }

  /**
   * Get a specific Jira issue by key with comprehensive field mapping
   */
  async getIssue(issueKey: string): Promise<JiraIssue> {
    try {
      // Check cache first
      const cachedIssue = this.getCachedIssue(issueKey);
      if (cachedIssue) {
        return cachedIssue;
      }

      // Request specific fields to ensure we get all the information we need
      // Include common custom fields that might contain epic links and other data
      const fieldsParam = [
        'summary', 'description', 'status', 'assignee', 'reporter',
        'created', 'updated', 'priority', 'issuetype', 'labels', 'project',
        'components', 'fixVersions', 'resolution', 'parent', 'comment',
        // Common custom fields (field IDs may vary by Jira instance)
        'customfield_10014', // Often Epic Link
        'customfield_10011', // Often Epic Name  
        'customfield_10016', // Often Story Points
        'customfield_10020', // Often Sprint
        'customfield_10001', // Often Epic Color
        'customfield_10002', // Often Epic Status
        'customfield_10008', // Sometimes Epic Link
        'customfield_10009', // Sometimes Epic Link
        'customfield_10010', // Sometimes Epic Link
        'customfield_10012', // Sometimes Epic Link
        'customfield_10013', // Sometimes Epic Link
        'customfield_10015', // Sometimes Epic Link
        'customfield_10003', // Sometimes Epic Link
        'customfield_10004', // Sometimes Epic Link
        'customfield_10005', // Sometimes Epic Link
        'customfield_10006', // Sometimes Epic Link
        'customfield_10007'  // Sometimes Epic Link
      ].join(',');

      const response = await fetch(`${this.baseUrl}/rest/api/2/issue/${issueKey}?fields=${fieldsParam}`, {
        method: 'GET',
        headers: {
          'Authorization': this.authHeader,
          'Accept': 'application/json'
        }
      });

      if (!response.ok) {
        throw new Error(`Jira API error: ${response.status} ${response.statusText}`);
      }

      const issue = await response.json() as any;
      
      // Log the raw response to help debug custom field mappings
      console.error(`[Jira] Raw issue data for ${issueKey}:`, JSON.stringify(issue.fields, null, 2));
      
      // Specifically log epic-related fields for debugging
      console.error(`[Jira] Epic debugging for ${issueKey}:`);
      console.error(`  - parent:`, issue.fields.parent);
      console.error(`  - customfield_10014:`, issue.fields.customfield_10014);
      console.error(`  - customfield_10011:`, issue.fields.customfield_10011);
      console.error(`  - issuetype:`, issue.fields.issuetype?.name);
      
      // Log all custom fields to identify the correct epic field
      const customFields = Object.keys(issue.fields).filter(key => key.startsWith('customfield_'));
      console.error(`[Jira] Available custom fields:`, customFields);
      customFields.forEach(field => {
        if (issue.fields[field] && (
          (typeof issue.fields[field] === 'string' && issue.fields[field].includes('-')) ||
          (typeof issue.fields[field] === 'object' && issue.fields[field].key)
        )) {
          console.error(`  - ${field}:`, issue.fields[field]);
        }
      });
      
      // Extract epic information from various possible fields
      let epicLink: string | undefined;
      let epicName: string | undefined;
      
      // Method 1: Check if this issue has a parent (for next-gen projects)
      if (issue.fields.parent) {
        epicLink = issue.fields.parent.key;
        epicName = issue.fields.parent.fields?.summary;
        console.error(`[Jira] Found epic via parent field: ${epicLink}`);
      }
      
      // Method 2: Check all possible custom fields for epic link (classic projects)
      if (!epicLink) {
        const epicFieldCandidates = [
          'customfield_10014', 'customfield_10008', 'customfield_10009', 'customfield_10010',
          'customfield_10012', 'customfield_10013', 'customfield_10015', 'customfield_10003',
          'customfield_10004', 'customfield_10005', 'customfield_10006', 'customfield_10007'
        ];
        
        for (const fieldId of epicFieldCandidates) {
          const fieldValue = issue.fields[fieldId];
          if (fieldValue) {
            if (typeof fieldValue === 'string' && fieldValue.includes('-')) {
              // Direct epic key string
              epicLink = fieldValue;
              console.error(`[Jira] Found epic via ${fieldId} (string): ${epicLink}`);
              break;
            } else if (fieldValue.key) {
              // Epic object with key property
              epicLink = fieldValue.key;
              epicName = fieldValue.fields?.summary || fieldValue.summary;
              console.error(`[Jira] Found epic via ${fieldId} (object): ${epicLink}`);
              break;
            }
          }
        }
      }
      
      // Method 3: If this IS an epic, get the epic name from customfield_10011
      if (issue.fields.issuetype.name === 'Epic' && issue.fields.customfield_10011) {
        epicName = issue.fields.customfield_10011;
        console.error(`[Jira] This is an epic with name: ${epicName}`);
      }

      // Extract sprint information from customfield_10020 (common sprint field)
      let sprintInfo: string | undefined;
      if (issue.fields.customfield_10020 && Array.isArray(issue.fields.customfield_10020)) {
        const activeSprint = issue.fields.customfield_10020.find((sprint: any) => sprint.state === 'ACTIVE');
        if (activeSprint) {
          sprintInfo = activeSprint.name;
        } else if (issue.fields.customfield_10020.length > 0) {
          // If no active sprint, get the most recent one
          sprintInfo = issue.fields.customfield_10020[issue.fields.customfield_10020.length - 1].name;
        }
      }

      // Extract story points from customfield_10016 (common story points field)
      let storyPoints: number | undefined;
      if (issue.fields.customfield_10016 && typeof issue.fields.customfield_10016 === 'number') {
        storyPoints = issue.fields.customfield_10016;
      }

      // Extract comments from the issue
      let comments: JiraComment[] = [];
      if (issue.fields.comment && issue.fields.comment.comments) {
        comments = issue.fields.comment.comments.map((comment: any) => ({
          id: comment.id,
          author: comment.author?.displayName || 'Unknown',
          body: comment.body || '',
          created: comment.created,
          updated: comment.updated
        }));
      }

      const issueData: JiraIssue = {
        // Basic issue information
        key: issue.key,
        summary: issue.fields.summary,
        description: issue.fields.description || '',
        status: issue.fields.status.name,
        assignee: issue.fields.assignee?.displayName || 'Unassigned',
        reporter: issue.fields.reporter?.displayName || 'Unknown',
        created: issue.fields.created,
        updated: issue.fields.updated,
        priority: issue.fields.priority?.name || 'Unknown',
        issueType: issue.fields.issuetype.name,
        labels: issue.fields.labels || [],
        project: issue.fields.project.name,
        
        // Extended information
        epicLink: epicLink,
        epicName: epicName,
        components: issue.fields.components?.map((comp: any) => comp.name) || [],
        fixVersions: issue.fields.fixVersions?.map((version: any) => version.name) || [],
        sprint: sprintInfo,
        storyPoints: storyPoints,
        resolution: issue.fields.resolution?.name || undefined,
        comments: comments
      };

      // Cache the issue for future requests
      this.cacheIssue(issueKey, issueData);
      
      return issueData;
    } catch (error) {
      console.error('Jira get issue error:', error);
      throw new Error(`Failed to get Jira issue: ${error}`);
    }
  }

  /**
   * Get cached issues and their comments for context-aware queries
   */
  getCachedIssues(): { issueKey: string; issue: JiraIssue; age: string }[] {
    const cached = [];
    for (const [issueKey, data] of this.issueCache.entries()) {
      const ageMs = Date.now() - data.timestamp;
      const ageMinutes = Math.floor(ageMs / (1000 * 60));
      cached.push({
        issueKey,
        issue: data.issue,
        age: ageMinutes < 1 ? 'just now' : `${ageMinutes} minutes ago`
      });
    }
    return cached.sort((a, b) => b.issue.updated.localeCompare(a.issue.updated));
  }

  /**
   * Search comments across cached issues
   */
  searchCachedComments(searchTerm: string): { issueKey: string; comments: JiraComment[] }[] {
    const results = [];
    const lowerSearchTerm = searchTerm.toLowerCase();
    
    for (const [issueKey, data] of this.issueCache.entries()) {
      if (data.issue.comments) {
        const matchingComments = data.issue.comments.filter(comment => 
          comment.body.toLowerCase().includes(lowerSearchTerm) ||
          comment.author.toLowerCase().includes(lowerSearchTerm)
        );
        
        if (matchingComments.length > 0) {
          results.push({
            issueKey,
            comments: matchingComments
          });
        }
      }
    }
    
    return results;
  }

  /**
   * Debug method to show all available fields for a Jira issue
   * This helps identify the correct custom field IDs for epic links and other fields
   */
  async debugIssueFields(issueKey: string): Promise<string> {
    try {
      // Fetch the issue with ALL fields using the expand parameter
      const response = await fetch(`${this.baseUrl}/rest/api/2/issue/${issueKey}`, {
        method: 'GET',
        headers: {
          'Authorization': this.authHeader,
          'Accept': 'application/json'
        }
      });

      if (!response.ok) {
        throw new Error(`Jira API error: ${response.status} ${response.statusText}`);
      }

      const issue = await response.json() as any;
      
      let debugReport = `Jira Field Debug Report for Issue: ${issueKey}\n`;
      debugReport += `Issue Type: ${issue.fields.issuetype?.name}\n`;
      debugReport += `Project: ${issue.fields.project?.name} (${issue.fields.project?.key})\n\n`;
      
      // Standard fields section
      debugReport += `=== STANDARD FIELDS ===\n`;
      debugReport += `Summary: ${issue.fields.summary}\n`;
      debugReport += `Status: ${issue.fields.status?.name}\n`;
      debugReport += `Priority: ${issue.fields.priority?.name}\n`;
      debugReport += `Issue Type: ${issue.fields.issuetype?.name}\n`;
      debugReport += `Parent: ${issue.fields.parent ? issue.fields.parent.key + ' - ' + issue.fields.parent.fields?.summary : 'None'}\n`;
      debugReport += `Components: ${issue.fields.components?.map((c: any) => c.name).join(', ') || 'None'}\n`;
      debugReport += `Fix Versions: ${issue.fields.fixVersions?.map((v: any) => v.name).join(', ') || 'None'}\n\n`;
      
      // Custom fields section
      debugReport += `=== CUSTOM FIELDS ===\n`;
      const customFields = Object.keys(issue.fields)
        .filter(key => key.startsWith('customfield_'))
        .sort();
      
      if (customFields.length === 0) {
        debugReport += `No custom fields found.\n`;
      } else {
        customFields.forEach(fieldId => {
          const fieldValue = issue.fields[fieldId];
          if (fieldValue !== null && fieldValue !== undefined) {
            debugReport += `${fieldId}: `;
            
            if (typeof fieldValue === 'string') {
              debugReport += `"${fieldValue}"\n`;
            } else if (typeof fieldValue === 'number') {
              debugReport += `${fieldValue}\n`;
            } else if (Array.isArray(fieldValue)) {
              debugReport += `[Array with ${fieldValue.length} items]\n`;
              if (fieldValue.length > 0 && fieldValue[0].name) {
                debugReport += `  First item: ${fieldValue[0].name}\n`;
              }
            } else if (fieldValue.key) {
              debugReport += `{Object: key="${fieldValue.key}"`;
              if (fieldValue.fields?.summary) {
                debugReport += `, summary="${fieldValue.fields.summary}"`;
              }
              if (fieldValue.name) {
                debugReport += `, name="${fieldValue.name}"`;
              }
              debugReport += `}\n`;
            } else {
              debugReport += `{Object: ${JSON.stringify(fieldValue).substring(0, 100)}...}\n`;
            }
          }
        });
      }
      
      // Epic analysis section
      debugReport += `\n=== EPIC LINK ANALYSIS ===\n`;
      
      // Check parent field
      if (issue.fields.parent) {
        debugReport += `✓ Parent field found: ${issue.fields.parent.key} (${issue.fields.parent.fields?.summary})\n`;
        debugReport += `  This suggests a next-gen project structure.\n`;
      } else {
        debugReport += `✗ No parent field found.\n`;
      }
      
      // Check common epic link fields
      const epicFieldCandidates = [
        'customfield_10014', 'customfield_10008', 'customfield_10009', 'customfield_10010',
        'customfield_10012', 'customfield_10013', 'customfield_10015', 'customfield_10003',
        'customfield_10004', 'customfield_10005', 'customfield_10006', 'customfield_10007'
      ];
      
      let epicFieldFound = false;
      epicFieldCandidates.forEach(fieldId => {
        const fieldValue = issue.fields[fieldId];
        if (fieldValue) {
          if (typeof fieldValue === 'string' && fieldValue.includes('-')) {
            debugReport += `✓ Potential epic link in ${fieldId}: "${fieldValue}"\n`;
            epicFieldFound = true;
          } else if (fieldValue.key && fieldValue.key.includes('-')) {
            debugReport += `✓ Potential epic link in ${fieldId}: "${fieldValue.key}" (${fieldValue.fields?.summary})\n`;
            epicFieldFound = true;
          }
        }
      });
      
      if (!epicFieldFound) {
        debugReport += `✗ No epic link fields found in common custom field locations.\n`;
        debugReport += `  Check the custom fields section above for any field containing epic-like keys (e.g., ABC-123).\n`;
      }
      
      // Epic name field
      if (issue.fields.customfield_10011) {
        debugReport += `✓ Epic name field (customfield_10011): "${issue.fields.customfield_10011}"\n`;
      } else {
        debugReport += `✗ No epic name field found in customfield_10011.\n`;
      }
      
      debugReport += `\n=== RECOMMENDATIONS ===\n`;
      if (issue.fields.parent) {
        debugReport += `• Your Jira uses next-gen project structure. Epic links should work via the 'parent' field.\n`;
      } else if (epicFieldFound) {
        debugReport += `• Update the epic field ID in the jira-connector.ts file based on the findings above.\n`;
      } else {
        debugReport += `• No epic links found. This issue may not be linked to an epic, or your Jira instance uses a different field.\n`;
        debugReport += `• Check with your Jira administrator for the correct epic link field configuration.\n`;
      }
      
      return debugReport;
      
    } catch (error) {
      console.error('Jira debug fields error:', error);
      throw new Error(`Failed to debug Jira issue fields: ${error}`);
    }
  }

  /**
   * Get current user's assigned issues
   */
  async getMyIssues(maxResults: number = 20): Promise<JiraSearchResult> {
    const jql = 'assignee = currentUser() AND resolution = Unresolved ORDER BY updated DESC';
    return this.searchIssues(jql, maxResults);
  }

  /**
   * Get recent issues from a project
   */
  async getProjectIssues(projectKey: string, maxResults: number = 20): Promise<JiraSearchResult> {
    const jql = `project = "${projectKey}" ORDER BY updated DESC`;
    return this.searchIssues(jql, maxResults);
  }

  /**
   * Check if query looks like JQL
   */
  private isJQL(query: string): boolean {
    // Look for JQL operators and proper syntax patterns
    const jqlPatterns = [
      /\b(assignee|reporter|status|priority|issuetype|project)\s*[!=<>~]\s*/i,
      /\bAND\b|\bOR\b/i,
      /\bORDER\s+BY\b/i,
      /currentUser\(\)/i,
      /\bIN\s*\(/i,
      /\bIS\s+(NOT\s+)?NULL\b/i,
      /\bIS\s+(NOT\s+)?EMPTY\b/i
    ];
    
    return jqlPatterns.some(pattern => pattern.test(query));
  }

  /**
   * Convert natural language to basic JQL
   */
  private convertNaturalLanguageToJQL(query: string): string {
    const lowerQuery = query.toLowerCase();
    console.error(`[Jira] Converting natural language: "${query}"`);
    console.error(`[Jira] Lowercase query: "${lowerQuery}"`);
    
    let jqlConditions: string[] = [];
    
    // Handle assignment
    if (lowerQuery.includes('my issues') || lowerQuery.includes('assigned to me')) {
      console.error(`[Jira] Adding assignee condition`);
      jqlConditions.push('assignee = currentUser()');
    }
    
    // Handle status conditions
    if (lowerQuery.includes('open') || lowerQuery.includes('unresolved')) {
      console.error(`[Jira] Adding unresolved condition`);
      jqlConditions.push('resolution = Unresolved');
    } else if (lowerQuery.includes('closed') || lowerQuery.includes('resolved') || lowerQuery.includes('done')) {
      jqlConditions.push('resolution IS NOT EMPTY');
    } else if (lowerQuery.includes('in progress') || lowerQuery.includes('active')) {
      jqlConditions.push('status = "In Progress"');
    } else if (!lowerQuery.includes('closed') && !lowerQuery.includes('resolved')) {
      // Default to unresolved if no status specified
      console.error(`[Jira] Adding default unresolved condition`);
      jqlConditions.push('resolution = Unresolved');
    }
    
    // Handle issue types
    if (lowerQuery.includes('bug') || lowerQuery.includes('defect')) {
      jqlConditions.push('issuetype = Bug');
    } else if (lowerQuery.includes('story') || lowerQuery.includes('user story')) {
      jqlConditions.push('issuetype = Story');
    } else if (lowerQuery.includes('task')) {
      console.error(`[Jira] Adding task condition`);
      jqlConditions.push('issuetype = Task');
    } else if (lowerQuery.includes('epic')) {
      jqlConditions.push('issuetype = Epic');
    }
    
    // Handle development-specific queries
    if (lowerQuery.includes('development')) {
      console.error(`[Jira] Adding development-related condition`);
      // Could add project filters or labels here if needed
    }
    
    // Handle priorities
    if (lowerQuery.includes('high priority') || lowerQuery.includes('urgent')) {
      jqlConditions.push('priority IN (High, Highest)');
    } else if (lowerQuery.includes('low priority')) {
      jqlConditions.push('priority IN (Low, Lowest)');
    }
    
    // Extract project name - handle various formats, avoid common words
    const projectMatches = [
      lowerQuery.match(/(?:project|in)\s+(?:the\s+)?([a-zA-Z0-9\-_]+)(?:\s+(?:project|sprint|for))/i),
      lowerQuery.match(/([a-zA-Z0-9\-_]+)\s+(?:project|sprint)/i),
      lowerQuery.match(/(?:project|in)\s+([a-zA-Z0-9\-_]+)$/i) // End of string
    ];
    
    for (const match of projectMatches) {
      if (match) {
        const projectName = match[1].trim().toLowerCase();
        // Skip common words that aren't project names
        if (!['current', 'the', 'my', 'all', 'any', 'this', 'that', 'sprint', 'task', 'issue'].includes(projectName)) {
          console.error(`[Jira] Found project: "${projectName}"`);
          jqlConditions.push(`project = "${projectName}"`);
          break;
        }
      }
    }
    
    // Handle sprint queries - simplified approach
    const sprintMatches = [
      lowerQuery.match(/sprint\s+(\d+)/i), // "Sprint 5"
      lowerQuery.match(/(\d+)\s+sprint/i), // "5 sprint"
    ];
    
    for (const match of sprintMatches) {
      if (match) {
        const sprintRef = match[1].trim();
        console.error(`[Jira] Found sprint reference: "${sprintRef}"`);
        
        // For numeric sprints, use sprint ID
        if (/^\d+$/.test(sprintRef)) {
          jqlConditions.push(`sprint = ${sprintRef}`);
        }
        break;
      }
    }
    
    // Handle current sprint references
    if (lowerQuery.includes('current') && lowerQuery.includes('sprint')) {
      console.error(`[Jira] Adding current sprint condition`);
      jqlConditions.push('sprint in openSprints()');
    }
    
    // Handle time-based filters
    if (lowerQuery.includes('today')) {
      jqlConditions.push('created >= startOfDay()');
    } else if (lowerQuery.includes('this week')) {
      jqlConditions.push('created >= startOfWeek()');
    } else if (lowerQuery.includes('last week')) {
      jqlConditions.push('created >= startOfWeek(-1w) AND created < startOfWeek()');
    }
    
    // If no specific conditions found, do a text search
    if (jqlConditions.length === 0) {
      // Remove common words and search in summary and description
      const searchTerms = query.replace(/\b(tasks?|issues?|tickets?|for|in|the|and|or|of|to|from)\b/gi, '').trim();
      if (searchTerms) {
        jqlConditions.push(`(summary ~ "${searchTerms}" OR description ~ "${searchTerms}")`);
      } else {
        jqlConditions.push('created >= -30d'); // Last 30 days as fallback
      }
    }
    
    // Build final JQL
    let jql = jqlConditions.join(' AND ');
    
    // Add default ordering
    if (!jql.toLowerCase().includes('order by')) {
      jql += ' ORDER BY updated DESC';
    }
    
    console.error(`[Jira] Final JQL: "${jql}"`);
    return jql;
  }
}
