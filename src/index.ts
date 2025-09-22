import 'dotenv/config';
import slackBolt from '@slack/bolt';
import { genkit, z } from 'genkit';
import { googleAI } from '@genkit-ai/google-genai';
import { startFlowServer } from '@genkit-ai/express';
import { runFlow } from 'genkit/beta/client';
import { organizeMessages } from './genkit/flowHandler.js';
import { formatMessages } from './slack/messageHandler.js';
import { createMcpHost } from '@genkit-ai/mcp';
import { readFileSync } from 'fs';
import { join } from 'path';

async function startSlackBolt() {
  const app = new slackBolt.App({
    token: process.env['SLACK_BOT_TOKEN']!,
    appToken: process.env['SLACK_APP_TOKEN']!,
    socketMode: true,
  });

  app.event('app_mention', async ({ event, say, client }) => {
    const messages = await formatMessages(event, client);

    const response = await runFlow({
      url: 'http://127.0.0.1:3400/chatFlow',
      input: {
        messages,
      }
    });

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
    async ({ messages }) => {
      const { newMessages, history } = organizeMessages(messages);
      const tools = await host.getActiveTools(ai);
      const resources = await host.getActiveResources(ai);
      return (await ai.prompt('chatbot')({
        botUserId: process.env['SLACK_BOT_USER_ID']!,
        prompt: newMessages,
      }, {
        messages: history,
        tools,
        resources,
        toolChoice: 'auto',
      })).text;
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
