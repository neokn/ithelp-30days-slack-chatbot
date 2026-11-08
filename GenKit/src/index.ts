import 'dotenv/config';
import { genkit, z, Document } from 'genkit';
import { liteLlm } from './plugin/litellm.js';
import { startFlowServer } from '@genkit-ai/express';
import { organizeMessages } from './genkit/flowHandler.js';
import { createMcpHost } from '@genkit-ai/mcp';
import { readFileSync } from 'fs';
import { join } from 'path';
import { logger } from 'genkit/logging';

// Set the desired log level
logger.setLogLevel('debug');

import { NodeSDK } from "@opentelemetry/sdk-node";
import { LangfuseSpanProcessor } from "@langfuse/otel";
import { googleAI } from '@genkit-ai/google-genai';
import { MessageContentsSchema } from './types.js';
import genkitEval, { GenkitMetric } from '@genkit-ai/evaluator';
import { ollama } from 'genkitx-ollama';

// new NodeSDK({
//   spanProcessors: [new LangfuseSpanProcessor()],
// }).start();

async function startGenkitFlow() {
  const ai = genkit({
    plugins: [
      googleAI(),
      liteLlm(),
      ollama({
        models: [
          {
            name: 'gemma3:27b-it-qat',
            type: 'chat',
          },
        ],
        embedders: [
          {
            name: 'embeddinggemma:300m',
            dimensions: 768,
          },
        ],
        serverAddress: 'http://127.0.0.1:11434',
      }),
      genkitEval({
        judge: ollama.model('gemma3:27b-it-qat'),
        embedder: ollama.embedder('embeddinggemma:300m'),
        metrics: [
          GenkitMetric.FAITHFULNESS, 
          GenkitMetric.ANSWER_RELEVANCY, 
          GenkitMetric.MALICIOUSNESS
        ],
      }),
    ],
  });

  const host = createMcpHost(JSON.parse(readFileSync(join(process.cwd(), 'config/mcp-config.json'), 'utf-8')));

  const SlackMessageContentsSchema = ai.defineSchema('SlackMessageContentsSchema', MessageContentsSchema);
  const SlackBotPromptInputSchema = ai.defineSchema('SlackBotPromptInputSchema', z.object({
    botUserId: z.string(),
    prompt: z.array(z.string())
  }));

  const dummyRetriever = ai.defineRetriever(
    {
      name: 'dummyRetriever',
    },
    async (i) => {
      const fact = `
      在浩瀚的宇宙中，太陽靜靜燃燒着，它是一顆黃矮星，屬於主序星的一員。正是這顆恆星，為地球提供了光與熱，使生命得以誕生與延續。太陽的能量讓海洋蒸發、雨水降落，推動了地球上無盡的循環。
      而說到生命，就不得不提到一切生命的基礎——水。它的化學式是 H₂O，簡單卻蘊藏著深奧的奧秘。由兩個氫原子與一個氧原子組成的分子，構成了地球上最珍貴的液體，滋養著無數生物，也塑造了人類文明的發展。
      生命進化至人類，體內的密碼被寫進了46條染色體之中，也就是23對。這些微小的基因組成，決定了我們的外貌、能力與遺傳特徵。從最初的單細胞到如今能夠思考宇宙的人類，這段旅程正是自然與時間共同編織的奇蹟。
      人類不僅探索自身，也探索宇宙的奧祕。愛因斯坦提出的著名方程式 E=mc²，揭示了質量與能量之間深刻的關聯。這個簡潔的公式，打開了現代物理的大門，也讓我們理解到宇宙中每一顆星星的能量來源。
      在這個知識與科技交織的時代，我們腳下的土地——台灣，以台北為首都，成為連結傳統與創新的城市。這片土地上的人們，從學習宇宙的運行到探索生命的奧祕，正以智慧與努力，延續著人類對真理的追尋。
      `;
      // Just return facts as documents.
      return { documents: [Document.fromText(fact)] };
    },
  );

  const chatFlow = ai.defineFlow({
    name: 'chatFlow',
    inputSchema: z.object({
      messages: z.array(z.object({
        text: z.string(),
        user: z.string(),
        ts: z.string(),
      })),
    }),
    outputSchema: z.object({
      text: MessageContentsSchema,
      traceId: z.string(),
      usage: z.object({
        inputTokens: z.number(),
        thoughtsTokens: z.number(),
        outputTokens: z.number(),
      })
    })
  },
    async ({ messages }, { sendChunk, trace }) => {
      const factDocs = await ai.retrieve({
        retriever: dummyRetriever,
        query: "",
      });
      const { newMessages, history } = organizeMessages(messages);
      console.log('newMessages: ', JSON.stringify(newMessages, null, 2));
      console.log('history: ', JSON.stringify(history, null, 2));
      const tools = await host.getActiveTools(ai);
      const resources = await host.getActiveResources(ai);
      let inputTokens = 0;
      let thoughtsTokens = 0;
      let outputTokens = 0;
      const { stream, response } = ai.prompt<typeof SlackBotPromptInputSchema, typeof SlackMessageContentsSchema>('talk_a_joke').stream({
        botUserId: process.env['SLACK_BOT_USER_ID']!,
        prompt: newMessages,
      }, {
        docs: factDocs,
        messages: history,
        tools,
        resources,
        toolChoice: 'auto',
        use: [
          async (req, next) => {
            try {
              const result = await next(req);
              console.log('result: ', JSON.stringify(result, null, 2));
              inputTokens += result.usage?.inputTokens ?? 0;
              thoughtsTokens += result.usage?.thoughtsTokens ?? 0;
              outputTokens += result.usage?.outputTokens ?? 0;
              return result;
            } catch (error) {
              return { message: { content: [{ text: `error: ${error}` }], role: 'model' } };
            }
          }
        ],
        metadata: {
          trace_id: trace.traceId,
        }
      });

      for await (const chunk of stream) {
        console.log('chunk1: ', JSON.stringify(chunk, null, 2));
        for (const content of chunk.content) {
          if (content.reasoning) {
            sendChunk(chunk.reasoning);
          }
        }
      }

      const result = await response;

      console.log('result: ', JSON.stringify(result, null, 2));

      return {
        text: result.output!,
        traceId: trace.traceId,
        usage: {
          inputTokens,
          thoughtsTokens,
          outputTokens,
        },
      };
    }
  );

  const port = process.env['GENKIT_PORT'] || 3400;
  startFlowServer({
    flows: [chatFlow],
    port: Number(port),
  });

  console.log(`GenKit Flow Server started on port ${port}`);
}

await startGenkitFlow().catch(console.error);
