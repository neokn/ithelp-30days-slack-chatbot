import 'dotenv/config';
import slackBolt from '@slack/bolt';
import { genkit, z } from 'genkit';
import { googleAI } from '@genkit-ai/google-genai';
import { startFlowServer } from '@genkit-ai/express';
import { streamFlow } from 'genkit/beta/client';
import { organizeMessages } from './genkit/flowHandler.js';
import { formatMessages } from './slack/messageHandler.js';
import { createMcpHost } from '@genkit-ai/mcp';
import { readFileSync } from 'fs';
import { join } from 'path';
import slackifyMarkdown from 'slackify-markdown';

async function startSlackBolt() {
  const app = new slackBolt.App({
    token: process.env['SLACK_BOT_TOKEN']!,
    appToken: process.env['SLACK_APP_TOKEN']!,
    socketMode: true,
  });

  app.event('app_mention', async ({ event, say, client }) => {
    const { ts: reasoningMessageTs } = await client.chat.postMessage({
      channel: event.channel,
      thread_ts: event.thread_ts || event.ts,
      text: `Thinking...`,
    });

    const messages = await formatMessages(event, client);

    const result = streamFlow({
      url: 'http://127.0.0.1:3400/chatFlow',
      input: {
        messages,
      }
    });

    let accumulatedReasoning = '';

    for await (const chunk of result.stream) {
      accumulatedReasoning += chunk;
      try {
        await client.chat.update({
          channel: event.channel,
          text: slackifyMarkdown(accumulatedReasoning),
          ts: reasoningMessageTs!
        });
      } catch (reasoningError) {
        console.log("accumulatedReasoning: ", accumulatedReasoning);
        console.error('Error sending/updating reasoning to Slack:', reasoningError);
      }
    }

    const response = await result.output;
    await say({ text: response, thread_ts: event.thread_ts || event.ts });
  });

  await app.start();
}

async function startGenkitFlow() {
  const ai = genkit({
    plugins: [
      googleAI({
        apiKey: process.env['GEMINI_API_KEY']!,
      }),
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
      const { stream, response } = ai.prompt('chatbot').stream({
        botUserId: process.env['SLACK_BOT_USER_ID']!,
        prompt: newMessages,
      }, {
        messages: history,
        tools,
        resources,
        toolChoice: 'auto',
      });

      for await (const chunk of stream) {
        for (const content of chunk.content) {
          if (content.reasoning) {
            sendChunk(chunk.reasoning);
          }
        }
      }

      return (await response).text;
    }
  );

  startFlowServer({
    flows: [chatFlow],
  });
}

async function main() {
  await Promise.all([
    startGenkitFlow(),
    startSlackBolt()
  ]);
  console.log('Service Started');
}

await main().catch(console.error);
