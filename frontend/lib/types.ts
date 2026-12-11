// Mirrors the backend's /api/search response.
export interface SearchResult {
  title: string;
  url: string;
  content: string;
  score: number;
  publishedDate?: string;
}

export interface SearchResponse {
  query: string;
  answer?: string;
  results: SearchResult[];
  responseTime: number;
}
