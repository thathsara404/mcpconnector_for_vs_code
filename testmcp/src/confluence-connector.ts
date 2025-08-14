import fetch from 'node-fetch';

export interface ConfluencePage {
  id: string;
  title: string;
  type: string;
  status: string;
  space: {
    key: string;
    name: string;
  };
  content?: string;
  excerpt?: string;
  url: string;
  created: string;
  updated: string;
  author: string;
  version: number;
}

export interface ConfluenceSearchResult {
  pages: ConfluencePage[];
  total: number;
  size: number;
  start: number;
}

export interface ConfluenceSpace {
  key: string;
  name: string;
  description?: string;
  type: string;
  homepage?: {
    id: string;
    title: string;
  };
}

export class ConfluenceConnector {
  private baseUrl: string;
  private token: string;
  private authHeader: string;

  constructor(baseUrl: string, token: string) {
    this.baseUrl = baseUrl.replace(/\/$/, ''); // Remove trailing slash
    this.token = token;
    // For Confluence Cloud with personal access tokens, use Bearer auth
    this.authHeader = `Bearer ${this.token}`;
    console.error(`[Confluence] Initialized with URL: ${this.baseUrl}`);
    console.error(`[Confluence] Using Bearer authentication`);
  }

  /**
   * Search for Confluence pages using a simple and reliable approach
   */
  async searchPages(query: string, limit: number = 20, spaceKey?: string): Promise<ConfluenceSearchResult> {
    try {
      // First try the simple content search endpoint which is more reliable
      console.error(`[Confluence] Trying simple content search for: "${query}"`);
      
      const params = new URLSearchParams({
        title: query,
        limit: limit.toString(),
        expand: 'space,history,version,body.view'
      });

      if (spaceKey) {
        params.append('spaceKey', spaceKey);
      }

      let response = await fetch(`${this.baseUrl}/rest/api/content?${params}`, {
        method: 'GET',
        headers: {
          'Authorization': this.authHeader,
          'Accept': 'application/json'
        }
      });

      console.error(`[Confluence] Simple search response: ${response.status} ${response.statusText}`);

      if (response.ok) {
        const data = await response.json() as any;
        console.error(`[Confluence] Simple search found ${data.results?.length || 0} results`);
        
        if (data.results && data.results.length > 0) {
          return this.formatSearchResults(data);
        }
      }

      // If simple search didn't work, try CQL search
      console.error(`[Confluence] Trying CQL search as fallback`);
      return await this.searchWithCQL(query, limit, spaceKey);
      
    } catch (error) {
      console.error('Confluence search error:', error);
      
      // Final fallback: try to get recent pages
      console.error(`[Confluence] All searches failed, trying recent pages`);
      try {
        return await this.getRecentPages(limit);
      } catch (fallbackError) {
        console.error('Confluence fallback search error:', fallbackError);
        throw new Error(`Failed to search Confluence pages: ${error}`);
      }
    }
  }

  /**
   * Search using CQL (Confluence Query Language) - more advanced but sometimes less reliable
   */
  private async searchWithCQL(query: string, limit: number = 20, spaceKey?: string): Promise<ConfluenceSearchResult> {
    let searchQuery = query;
    if (spaceKey) {
      searchQuery = `${query} AND space.key=${spaceKey}`;
    }

    console.error(`[Confluence] Searching with CQL: ${searchQuery}`);
    console.error(`[Confluence] Using URL: ${this.baseUrl}/rest/api/search`);

    const params = new URLSearchParams({
      cql: searchQuery,
      limit: limit.toString(),
      expand: 'content.view,space,history,version'
    });

    const response = await fetch(`${this.baseUrl}/rest/api/search?${params}`, {
      method: 'GET',
      headers: {
        'Authorization': this.authHeader,
        'Accept': 'application/json'
      }
    });

    console.error(`[Confluence] CQL Response status: ${response.status} ${response.statusText}`);

    if (!response.ok) {
      const errorBody = await response.text();
      console.error(`[Confluence] CQL Error response body: ${errorBody}`);
      throw new Error(`Confluence CQL API error: ${response.status} ${response.statusText}. Body: ${errorBody}`);
    }

    const data = await response.json() as any;
    console.error(`[Confluence] CQL Raw search response:`, JSON.stringify(data, null, 2));
    
    return this.formatCQLResults(data);
  }

  /**
   * Format results from simple content API
   */
  private formatSearchResults(data: any): ConfluenceSearchResult {
    const pages: ConfluencePage[] = (data.results || []).map((page: any) => {
      const space = page.space || {};
      const history = page.history || {};
      const createdBy = history.createdBy || {};
      const version = page.version || {};
      const links = page._links || {};

      return {
        id: page.id || 'unknown',
        title: page.title || 'Untitled',
        type: page.type || 'page',
        status: page.status || 'current',
        space: {
          key: space.key || 'unknown',
          name: space.name || 'Unknown Space'
        },
        content: page.body?.view?.value || '',
        excerpt: `Page from ${space.name || 'Unknown Space'}`,
        url: links.webui ? `${this.baseUrl}${links.webui}` : `${this.baseUrl}/pages/viewpage.action?pageId=${page.id}`,
        created: history.createdDate || '',
        updated: history.lastUpdated?.when || '',
        author: createdBy.displayName || 'Unknown',
        version: version.number || 1
      };
    });

    return {
      pages,
      total: data.size || pages.length,
      size: data.size || pages.length,
      start: data.start || 0
    };
  }

  /**
   * Format results from CQL search API
   */
  private formatCQLResults(data: any): ConfluenceSearchResult {
    // Safely map results with null checks
    const pages: ConfluencePage[] = (data.results || []).map((result: any) => {
      // Safely extract content information
      const content = result.content || {};
      const space = content.space || {};
      const history = content.history || {};
      const createdBy = history.createdBy || {};
      const version = content.version || {};
      const links = content._links || {};

      return {
        id: content.id || result.id || 'unknown',
        title: content.title || result.title || 'Untitled',
        type: content.type || 'page',
        status: content.status || 'current',
        space: {
          key: space.key || 'unknown',
          name: space.name || 'Unknown Space'
        },
        content: content.body?.view?.value || result.excerpt || '',
        excerpt: result.excerpt || '',
        url: links.webui ? `${this.baseUrl}${links.webui}` : `${this.baseUrl}/pages/viewpage.action?pageId=${content.id}`,
        created: history.createdDate || result.created || '',
        updated: result.lastModified || history.lastUpdated?.when || '',
        author: createdBy.displayName || 'Unknown',
        version: version.number || 1
      };
    });

    return {
      pages,
      total: data.totalSize || 0,
      size: data.size || pages.length,
      start: data.start || 0
    };
  }

  /**
   * Get a specific Confluence page by ID
   */
  async getPage(pageId: string): Promise<ConfluencePage> {
    try {
      console.error(`[Confluence] Getting page: ${pageId}`);
      
      const response = await fetch(`${this.baseUrl}/rest/api/content/${pageId}?expand=body.view,space,history,version`, {
        method: 'GET',
        headers: {
          'Authorization': this.authHeader,
          'Accept': 'application/json'
        }
      });

      console.error(`[Confluence] Get page response status: ${response.status} ${response.statusText}`);

      if (!response.ok) {
        const errorBody = await response.text();
        console.error(`[Confluence] Get page error response body: ${errorBody}`);
        throw new Error(`Confluence API error: ${response.status} ${response.statusText}. Body: ${errorBody}`);
      }

      const page = await response.json() as any;
      console.error(`[Confluence] Raw page data:`, JSON.stringify(page, null, 2));
      
      // Safely extract page information with null checks
      const space = page.space || {};
      const history = page.history || {};
      const createdBy = history.createdBy || {};
      const lastUpdated = history.lastUpdated || {};
      const version = page.version || {};
      const links = page._links || {};
      
      return {
        id: page.id || 'unknown',
        title: page.title || 'Untitled',
        type: page.type || 'page',
        status: page.status || 'current',
        space: {
          key: space.key || 'unknown',
          name: space.name || 'Unknown Space'
        },
        content: page.body?.view?.value || '',
        url: links.webui ? `${this.baseUrl}${links.webui}` : `${this.baseUrl}/pages/viewpage.action?pageId=${page.id}`,
        created: history.createdDate || '',
        updated: lastUpdated.when || '',
        author: createdBy.displayName || 'Unknown',
        version: version.number || 1
      };
    } catch (error) {
      console.error('Confluence get page error:', error);
      throw new Error(`Failed to get Confluence page: ${error}`);
    }
  }

  /**
   * Search pages using natural language query - simplified approach
   */
  async searchWithNaturalLanguage(query: string, limit: number = 20): Promise<ConfluenceSearchResult> {
    console.error(`[Confluence] Natural language search for: "${query}"`);
    
    // Extract space key if mentioned in the query
    const spaceMatch = query.match(/\b(space|in)\s+([A-Z]{2,10})\b/i);
    const spaceKey = spaceMatch ? spaceMatch[2].toUpperCase() : undefined;
    
    if (spaceKey) {
      console.error(`[Confluence] Detected space key: ${spaceKey}`);
    }
    
    // Clean the query - remove common words and focus on key terms
    const cleanedQuery = query
      .replace(/\b(space|in|the|and|or|for|about|documentation|docs|guide|tutorial)\b/gi, '')
      .replace(/\s+/g, ' ')
      .trim();
    
    console.error(`[Confluence] Cleaned query: "${cleanedQuery}"`);
    
    try {
      // Try different search approaches in order of reliability
      const searchAttempts = [
        // 1. Simple title search
        () => this.searchPages(cleanedQuery, limit, spaceKey),
        
        // 2. If space was detected, search just in that space
        ...(spaceKey ? [() => this.searchInSpace(cleanedQuery, spaceKey, limit)] : []),
        
        // 3. Broader search with original query
        () => this.searchPages(query, limit),
        
        // 4. Get recent pages as last resort
        () => this.getRecentPages(limit)
      ];
      
      for (let i = 0; i < searchAttempts.length; i++) {
        try {
          const result = await searchAttempts[i]();
          if (result.pages.length > 0) {
            console.error(`[Confluence] Search attempt ${i + 1} found ${result.pages.length} results`);
            return result;
          }
        } catch (attemptError) {
          console.error(`[Confluence] Search attempt ${i + 1} failed: ${attemptError}`);
        }
      }
      
      // Return empty result if all attempts failed
      return {
        pages: [],
        total: 0,
        size: 0,
        start: 0
      };
      
    } catch (error) {
      console.error(`[Confluence] Natural language search failed: ${error}`);
      throw new Error(`Failed to search Confluence: ${error}`);
    }
  }

  /**
   * Fallback search method using content endpoint
   */
  private async fallbackSearch(query: string, limit: number = 20): Promise<ConfluenceSearchResult> {
    try {
      console.error(`[Confluence] Using fallback search for: ${query}`);
      
      const params = new URLSearchParams({
        title: query,
        limit: limit.toString(),
        expand: 'space,history,version'
      });

      const response = await fetch(`${this.baseUrl}/rest/api/content?${params}`, {
        method: 'GET',
        headers: {
          'Authorization': this.authHeader,
          'Accept': 'application/json'
        }
      });

      console.error(`[Confluence] Fallback response status: ${response.status} ${response.statusText}`);

      if (!response.ok) {
        const errorBody = await response.text();
        console.error(`[Confluence] Fallback error response body: ${errorBody}`);
        throw new Error(`Confluence fallback API error: ${response.status} ${response.statusText}. Body: ${errorBody}`);
      }

      const data = await response.json() as any;
      console.error(`[Confluence] Fallback raw response:`, JSON.stringify(data, null, 2));
      
      // Map fallback results
      const pages: ConfluencePage[] = (data.results || []).map((page: any) => {
        const space = page.space || {};
        const history = page.history || {};
        const createdBy = history.createdBy || {};
        const version = page.version || {};
        const links = page._links || {};

        return {
          id: page.id || 'unknown',
          title: page.title || 'Untitled',
          type: page.type || 'page',
          status: page.status || 'current',
          space: {
            key: space.key || 'unknown',
            name: space.name || 'Unknown Space'
          },
          content: '', // Content not available in this endpoint
          excerpt: `Page from ${space.name || 'Unknown Space'}`,
          url: links.webui ? `${this.baseUrl}${links.webui}` : `${this.baseUrl}/pages/viewpage.action?pageId=${page.id}`,
          created: history.createdDate || '',
          updated: history.lastUpdated?.when || '',
          author: createdBy.displayName || 'Unknown',
          version: version.number || 1
        };
      });

      return {
        pages,
        total: data.size || pages.length,
        size: data.size || pages.length,
        start: data.start || 0
      };
    } catch (error) {
      console.error('Confluence fallback search error:', error);
      throw new Error(`Failed to search Confluence pages (fallback): ${error}`);
    }
  }

  /**
   * Get pages from a specific space
   */
  async getSpacePages(spaceKey: string, limit: number = 20): Promise<ConfluenceSearchResult> {
    const cql = `space.key=${spaceKey} AND type=page`;
    return this.searchPages(cql, limit);
  }

  /**
   * Get recent pages
   */
  async getRecentPages(limit: number = 20): Promise<ConfluenceSearchResult> {
    const cql = 'type=page ORDER BY lastmodified DESC';
    return this.searchPages(cql, limit);
  }

  /**
   * Get all spaces
   */
  async getSpaces(limit: number = 50): Promise<ConfluenceSpace[]> {
    try {
      const params = new URLSearchParams({
        limit: limit.toString(),
        expand: 'description,homepage'
      });

      const response = await fetch(`${this.baseUrl}/rest/api/space?${params}`, {
        method: 'GET',
        headers: {
          'Authorization': this.authHeader,
          'Accept': 'application/json'
        }
      });

      if (!response.ok) {
        throw new Error(`Confluence API error: ${response.status} ${response.statusText}`);
      }

      const data = await response.json() as any;
      
      return data.results.map((space: any) => ({
        key: space.key,
        name: space.name,
        description: space.description?.plain?.value || '',
        type: space.type,
        homepage: space.homepage ? {
          id: space.homepage.id,
          title: space.homepage.title
        } : undefined
      }));
    } catch (error) {
      console.error('Confluence get spaces error:', error);
      throw new Error(`Failed to get Confluence spaces: ${error}`);
    }
  }

  /**
   * Convert natural language to CQL
   */
  private convertNaturalLanguageToCQL(query: string): string {
    const lowerQuery = query.toLowerCase();
    console.error(`[Confluence] Converting natural language: "${query}"`);
    
    // Handle common natural language patterns
    if (lowerQuery.includes('recent') || lowerQuery.includes('latest')) {
      if (lowerQuery.includes('space')) {
        const spaceMatch = lowerQuery.match(/space[\s:]+([\w-]+)/i);
        if (spaceMatch) {
          const cql = `space.key="${spaceMatch[1]}" AND type=page ORDER BY lastmodified DESC`;
          console.error(`[Confluence] Generated CQL: ${cql}`);
          return cql;
        }
      }
      const cql = 'type=page ORDER BY lastmodified DESC';
      console.error(`[Confluence] Generated CQL: ${cql}`);
      return cql;
    }
    
    if (lowerQuery.includes('documentation') || lowerQuery.includes('docs')) {
      const cql = `(title ~ "documentation" OR text ~ "documentation") AND type=page`;
      console.error(`[Confluence] Generated CQL: ${cql}`);
      return cql;
    }
    
    if (lowerQuery.includes('api') || lowerQuery.includes('endpoint')) {
      const cql = `(title ~ "api" OR text ~ "api" OR title ~ "endpoint" OR text ~ "endpoint") AND type=page`;
      console.error(`[Confluence] Generated CQL: ${cql}`);
      return cql;
    }
    
    if (lowerQuery.includes('guide') || lowerQuery.includes('tutorial')) {
      const cql = `(title ~ "guide" OR text ~ "guide" OR title ~ "tutorial" OR text ~ "tutorial") AND type=page`;
      console.error(`[Confluence] Generated CQL: ${cql}`);
      return cql;
    }
    
    // Extract space name if mentioned
    const spaceMatch = lowerQuery.match(/space[\s:]+([\w-]+)/i);
    if (spaceMatch) {
      const cql = `space.key="${spaceMatch[1]}" AND (title ~ "${query}" OR text ~ "${query}") AND type=page`;
      console.error(`[Confluence] Generated CQL: ${cql}`);
      return cql;
    }
    
    // Clean the query for CQL
    const cleanQuery = query.replace(/['"]/g, '').trim();
    
    // Default: search in title and content
    const cql = `(title ~ "${cleanQuery}" OR text ~ "${cleanQuery}") AND type=page`;
    console.error(`[Confluence] Generated CQL: ${cql}`);
    return cql;
  }

  /**
   * Test connection to Confluence
   */
  async testConnection(): Promise<boolean> {
    try {
      console.error(`[Confluence] Testing connection to: ${this.baseUrl}`);
      
      // Try to get current user info
      const response = await fetch(`${this.baseUrl}/rest/api/user/current`, {
        method: 'GET',
        headers: {
          'Authorization': this.authHeader,
          'Accept': 'application/json'
        }
      });
      
      console.error(`[Confluence] Connection test response: ${response.status} ${response.statusText}`);
      
      if (response.ok) {
        console.error('[Confluence] Bearer authentication successful');
        return true;
      }
      
      // If that fails, try a simpler endpoint
      const spaceResponse = await fetch(`${this.baseUrl}/rest/api/space?limit=1`, {
        method: 'GET',
        headers: {
          'Authorization': this.authHeader,
          'Accept': 'application/json'
        }
      });
      
      console.error(`[Confluence] Space endpoint test response: ${spaceResponse.status} ${spaceResponse.statusText}`);
      
      return spaceResponse.ok;
    } catch (error) {
      console.error('[Confluence] Connection test failed:', error);
      return false;
    }
  }

  /**
   * Debug method to test Confluence connection and show API response structure
   */
  async debugConnection(): Promise<string> {
    try {
      let debugReport = `Confluence Connection Debug Report\n\n`;
      debugReport += `Base URL: ${this.baseUrl}\n`;
      debugReport += `Auth Header: Bearer [token hidden]\n\n`;
      
      // Test 1: Check connection
      debugReport += `=== CONNECTION TEST ===\n`;
      const isConnected = await this.testConnection();
      debugReport += `Connection Status: ${isConnected ? 'SUCCESS' : 'FAILED'}\n\n`;
      
      if (!isConnected) {
        debugReport += `Connection failed. Please check:\n`;
        debugReport += `1. CONFLUENCE_URL is correct (${this.baseUrl})\n`;
        debugReport += `2. CONFLUENCE_PERSONAL_TOKEN is valid\n`;
        debugReport += `3. Token has appropriate permissions\n`;
        return debugReport;
      }
      
      // Test 2: Try simple search
      debugReport += `=== SIMPLE SEARCH TEST ===\n`;
      try {
        const testQuery = 'type=page';
        debugReport += `Testing CQL: ${testQuery}\n`;
        
        const params = new URLSearchParams({
          cql: testQuery,
          limit: '1',
          expand: 'content.view,space,history,version'
        });

        const response = await fetch(`${this.baseUrl}/rest/api/search?${params}`, {
          method: 'GET',
          headers: {
            'Authorization': this.authHeader,
            'Accept': 'application/json'
          }
        });

        debugReport += `Response Status: ${response.status} ${response.statusText}\n`;
        
        if (response.ok) {
          const data = await response.json() as any;
          debugReport += `Response Structure:\n`;
          debugReport += `- totalSize: ${data.totalSize}\n`;
          debugReport += `- size: ${data.size}\n`;
          debugReport += `- start: ${data.start}\n`;
          debugReport += `- results array length: ${data.results?.length || 0}\n`;
          
          if (data.results && data.results.length > 0) {
            const firstResult = data.results[0];
            debugReport += `\nFirst Result Structure:\n`;
            debugReport += `- result keys: ${Object.keys(firstResult).join(', ')}\n`;
            
            if (firstResult.content) {
              debugReport += `- content keys: ${Object.keys(firstResult.content).join(', ')}\n`;
              
              if (firstResult.content.space) {
                debugReport += `- space keys: ${Object.keys(firstResult.content.space).join(', ')}\n`;
                debugReport += `- space.key: ${firstResult.content.space.key}\n`;
                debugReport += `- space.name: ${firstResult.content.space.name}\n`;
              } else {
                debugReport += `- space: NOT FOUND\n`;
              }
            } else {
              debugReport += `- content: NOT FOUND\n`;
            }
          }
          
          debugReport += `\nRaw Response Sample:\n`;
          debugReport += JSON.stringify(data, null, 2).substring(0, 1000) + '...\n';
        } else {
          const errorText = await response.text();
          debugReport += `Error Response: ${errorText}\n`;
        }
        
      } catch (searchError) {
        debugReport += `Search Test Error: ${searchError}\n`;
      }
      
      return debugReport;
      
    } catch (error) {
      return `Debug failed: ${error}`;
    }
  }

  /**
   * Get page from Confluence URL
   */
  async getPageFromUrl(url: string): Promise<ConfluencePage | null> {
    try {
      console.error(`[Confluence] Parsing URL: ${url}`);
      
      // Parse display URL format: /display/SPACEKEY/Page+Title
      const displayMatch = url.match(/\/display\/([^\/]+)\/([^#?]+)/i);
      if (displayMatch) {
        const spaceKey = displayMatch[1];
        let pageTitle = decodeURIComponent(displayMatch[2].replace(/\+/g, ' '));
        
        console.error(`[Confluence] Extracted - Space: ${spaceKey}, Title: ${pageTitle}`);
        
        // Try multiple search strategies
        const searchStrategies = [
          // Strategy 1: Exact title match
          `space.key="${spaceKey}" AND title="${pageTitle}" AND type=page`,
          // Strategy 2: Title contains (case insensitive)
          `space.key="${spaceKey}" AND title ~ "${pageTitle}" AND type=page`,
          // Strategy 3: Text search in that space
          `space.key="${spaceKey}" AND text ~ "${pageTitle}" AND type=page`,
          // Strategy 4: Individual words
          ...pageTitle.split(/\s+/).filter(word => word.length > 2).map(word => 
            `space.key="${spaceKey}" AND (title ~ "${word}" OR text ~ "${word}") AND type=page`
          ),
          // Strategy 5: Any content in that space (to test space access)
          `space.key="${spaceKey}" AND type=page ORDER BY lastmodified DESC`
        ];
        
        for (let i = 0; i < searchStrategies.length; i++) {
          const cql = searchStrategies[i];
          console.error(`[Confluence] Strategy ${i + 1}: ${cql}`);
          
          try {
            const searchResult = await this.searchPages(cql, i < 4 ? 5 : 1);
            
            if (searchResult.pages.length > 0) {
              console.error(`[Confluence] Strategy ${i + 1} found ${searchResult.pages.length} results`);
              
              // For exact matches (first few strategies), return the first result
              if (i < 3) {
                const page = searchResult.pages[0];
                console.error(`[Confluence] Found page: ${page.id} - ${page.title}`);
                return await this.getPage(page.id);
              }
              
              // For other strategies, look for best title match
              for (const page of searchResult.pages) {
                const titleLower = page.title.toLowerCase();
                const searchLower = pageTitle.toLowerCase();
                
                if (titleLower.includes(searchLower) || searchLower.includes(titleLower)) {
                  console.error(`[Confluence] Found best match: ${page.id} - ${page.title}`);
                  return await this.getPage(page.id);
                }
              }
              
              // If we're just checking space access (last strategy), don't return anything
              if (i === searchStrategies.length - 1) {
                console.error(`[Confluence] Space ${spaceKey} is accessible, but specific page not found`);
                break;
              }
            } else {
              console.error(`[Confluence] Strategy ${i + 1} found no results`);
            }
          } catch (strategyError) {
            console.error(`[Confluence] Strategy ${i + 1} failed: ${strategyError}`);
          }
        }
        
        // If no strategies worked, provide detailed feedback
        console.error(`[Confluence] All search strategies failed for page: ${pageTitle} in space: ${spaceKey}`);
        return null;
      }
      
      // Parse pageId URL format: pageId=123456
      const pageIdMatch = url.match(/pageId=(\d+)/i);
      if (pageIdMatch) {
        const pageId = pageIdMatch[1];
        console.error(`[Confluence] Extracted pageId: ${pageId}`);
        return await this.getPage(pageId);
      }
      
      console.error(`[Confluence] Could not parse URL format: ${url}`);
      return null;
      
    } catch (error) {
      console.error(`[Confluence] Error getting page from URL: ${error}`);
      throw new Error(`Failed to get page from URL: ${error}`);
    }
  }

  /**
   * Search with space-specific query
   */
  async searchInSpace(query: string, spaceKey: string, limit: number = 20): Promise<ConfluenceSearchResult> {
    try {
      console.error(`[Confluence] Searching in space ${spaceKey} for: ${query}`);
      
      // Try exact title match first
      let cql = `space.key="${spaceKey}" AND title="${query}" AND type=page`;
      console.error(`[Confluence] Trying exact match CQL: ${cql}`);
      
      let result = await this.searchPages(cql, limit);
      
      if (result.pages.length === 0) {
        // Try text search
        cql = `space.key="${spaceKey}" AND (title ~ "${query}" OR text ~ "${query}") AND type=page`;
        console.error(`[Confluence] Trying text search CQL: ${cql}`);
        result = await this.searchPages(cql, limit);
      }
      
      if (result.pages.length === 0) {
        // Try partial matches with individual words
        const words = query.split(/\s+/).filter(word => word.length > 2);
        if (words.length > 1) {
          const wordQueries = words.map(word => `(title ~ "${word}" OR text ~ "${word}")`).join(' AND ');
          cql = `space.key="${spaceKey}" AND ${wordQueries} AND type=page`;
          console.error(`[Confluence] Trying word-based CQL: ${cql}`);
          result = await this.searchPages(cql, limit);
        }
      }
      
      return result;
      
    } catch (error) {
      console.error(`[Confluence] Error searching in space: ${error}`);
      throw new Error(`Failed to search in space ${spaceKey}: ${error}`);
    }
  }

  /**
   * Extract text content from HTML
   */
  private extractTextFromHtml(html: string): string {
    // Simple HTML to text conversion (you might want to use a proper library for this)
    return html
      .replace(/<[^>]*>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .substring(0, 500); // Limit excerpt length
  }
}
