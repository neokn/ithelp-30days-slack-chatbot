import 'dotenv/config';
import { genkit, z } from 'genkit';
import { liteLlm } from './plugin/litellm.js';
import { startFlowServer } from '@genkit-ai/express';
import { organizeMessages } from './genkit/flowHandler.js';
import { createMcpHost } from '@genkit-ai/mcp';
import { readFileSync } from 'fs';
import { join } from 'path';
import { NodeSDK } from "@opentelemetry/sdk-node";
import { LangfuseSpanProcessor } from "@langfuse/otel";

new NodeSDK({
  spanProcessors: [new LangfuseSpanProcessor()],
}).start();

async function startGenkitFlow() {
  const ai = genkit({
    plugins: [
      liteLlm(),
    ],
  });

  const host = createMcpHost(JSON.parse(readFileSync(join(process.cwd(), 'config/mcp-config.json'), 'utf-8')));

  const chatFlow = ai.defineFlow({
      name: 'chatFlow',
      inputSchema: z.object({
        messages: z.array(z.object({
          text: z.string(),
          user: z.string(),
          ts: z.string(),
        })),
      }),
    },
    async ({ messages }, { sendChunk }) => {
      const { newMessages, history } = organizeMessages(messages);
      const tools = await host.getActiveTools(ai);
      const resources = await host.getActiveResources(ai);
      let inputTokens = 0;
      let thoughtsTokens = 0;
      let outputTokens = 0;
      const { stream, response } = ai.prompt('chatbot').stream({
        botUserId: process.env['SLACK_BOT_USER_ID']!,
        prompt: newMessages,
      }, {
        messages: history,
        tools,
        resources,
        toolChoice: 'auto',
        use: [
          async (req, next) => {
            try {
              const result = await next(req);
              inputTokens += result.usage?.inputTokens ?? 0;
              thoughtsTokens += result.usage?.thoughtsTokens ?? 0;
              outputTokens += result.usage?.outputTokens ?? 0;
              return result;
            } catch (error) {
              return { message: { content: [{ text: `error: ${error}` }], role: 'model' } };
            }
          }
        ],
      });

      for await (const chunk of stream) {
        for (const content of chunk.content) {
          if (content.reasoning) {
            sendChunk(chunk.reasoning);
          }
        }
      }

      const result = await response;

      return {
        text: result.text,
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
