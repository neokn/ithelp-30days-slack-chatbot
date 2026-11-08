// ====================================
// 🔍 Kibana URL to Elasticsearch Query DSL Tools for GenKit
// ====================================

import { z } from 'genkit';
import type { Genkit } from 'genkit';
import * as rison from 'rison-node';
import { buildEsQuery, type Filter, type Query } from '@vartoso/kql-to-dsl';

/**
 * Kibana URL 轉換為 Elasticsearch Query DSL 的工具
 */
export const createKibanaUrlToElasticQueryDslTool = (ai: Genkit) => {
  return ai.dynamicTool(
    {
      name: 'kibana_url_to_elastic_query_dsl',
      description: 'Convert Kibana URL to Elasticsearch Query DSL. Parses Kibana discover URL and extracts query parameters, filters, and time range to generate corresponding Elasticsearch query.',
      inputSchema: z.object({
        kibanaUrl: z.string().describe('The Kibana discover URL containing query parameters, filters, and time range in rison format')
      }),
      outputSchema: z.object({
        queryDsl: z.record(z.unknown()).describe('The generated Elasticsearch Query DSL object'),
        extractedParams: z.object({
          timeRange: z.object({
            from: z.string().describe('Start time from the URL'),
            to: z.string().describe('End time from the URL')
          }).optional(),
          query: z.record(z.unknown()).describe('The extracted query object').optional(),
          filters: z.array(z.record(z.unknown())).describe('The extracted filters array').optional()
        }).describe('Extracted parameters from the Kibana URL for debugging'),
        original: z.string().describe('The original Kibana URL (path + hash)')
      })
    },
    async ({ kibanaUrl }) => {
      try {
        // 1. 解析 URL
        const parsed = new URL(kibanaUrl);
        
        // 驗證 URL 是否包含 hash
        if (!parsed.hash) {
          throw new Error('Invalid Kibana URL: No hash fragment found. Expected Kibana discover URL format.');
        }
        
        const hash = parsed.hash.substring(2); // 移除 '#/'
        const params = new URLSearchParams(hash);
        
        // 驗證必要參數是否存在
        const _gParam = params.get('_g');
        const _aParam = params.get('_a');
        
        if (!_gParam) {
          throw new Error('Invalid Kibana URL: Missing _g parameter (global state)');
        }
        
        if (!_aParam) {
          throw new Error('Invalid Kibana URL: Missing _a parameter (app state)');
        }
        
        // 2. 解碼 rison 參數
        let _g: any;
        let _a: { query: Query; filters: Filter[] };
        
        try {
          _g = rison.decode(decodeURIComponent(_gParam));
        } catch (error) {
          throw new Error(`Failed to decode _g parameter: ${error instanceof Error ? error.message : 'Invalid rison format'}`);
        }
        
        try {
          _a = rison.decode(decodeURIComponent(_aParam)) as {
            query: Query;
            filters: Filter[];
          };
        } catch (error) {
          throw new Error(`Failed to decode _a parameter: ${error instanceof Error ? error.message : 'Invalid rison format'}`);
        }
        
        // 3. 建立時間範圍 filter
        const getTimeFilter = (g: any, timeFieldName: string): Filter => {
          if (!g.time || !g.time.from || !g.time.to) {
            throw new Error('Invalid time range in _g parameter');
          }
          
          return {
            meta: {
              type: "range",
              key: timeFieldName,
              params: {
                gte: g.time.from,
                lte: g.time.to,
                format: "strict_date_optional_time"
              },
            },
            query: {
              range: {
                [timeFieldName]: {
                  gte: g.time.from,
                  lte: g.time.to,
                  format: "strict_date_optional_time"
                }
              }
            }
          };
        };
        
        // 4. 確保 filters 陣列存在
        if (!_a.filters) {
          _a.filters = [];
        }
        
        // 5. 添加時間 filter
        _a.filters.push(getTimeFilter(_g, "@timestamp"));
        
        // 6. 建立 Elasticsearch Query DSL
        const queryDsl = buildEsQuery(undefined, _a.query, _a.filters, undefined);
        
        // 7. 準備回傳資料
        const extractedParams = {
          timeRange: _g.time ? {
            from: _g.time.from,
            to: _g.time.to
          } : undefined,
          query: _a.query,
          filters: _a.filters
        };
        
        return {
          queryDsl: {
            query: queryDsl, 
            size: 100,
            sort: [
              {
                "@timestamp": {
                  order: "asc"
                }
              }
            ]
          },
          extractedParams,
          original: parsed.pathname + parsed.hash
        };
        
      } catch (error) {
        throw new Error(`Failed to convert Kibana URL to Elasticsearch Query DSL: ${error instanceof Error ? error.message : 'Unknown error'}`);
      }
    }
  );
};
