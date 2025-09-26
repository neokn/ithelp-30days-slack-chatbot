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
    await say({ text: response.text, blocks: [
      {
        "type": "section",
        "text": {
          "type": "mrkdwn",
          "text": response.text
        }
      },
      {
        "type": "divider"
      },
      {
        "type": "rich_text",
        "elements": [
          {
            "type": "rich_text_section",
            "elements": [
              {
                "type": "text",
                "text": "usage:\n"
              }
            ]
          },
          {
            "type": "rich_text_list",
            "style": "bullet",
            "indent": 0,
            "elements": [
              {
                "type": "rich_text_section",
                "elements": [
                  {
                    "type": "text",
                    "text": "input tokens: " + response.usage.inputTokens
                  }
                ]
              },
              {
                "type": "rich_text_section",
                "elements": [
                  {
                    "type": "text",
                    "text": "thoughts tokens: " + response.usage.thoughtsTokens
                  }
                ]
              },
              {
                "type": "rich_text_section",
                "elements": [
                  {
                    "type": "text",
                    "text": "output tokens: " + response.usage.outputTokens
                  }
                ]
              }
            ]
          }
        ]
      }
    ], thread_ts: event.thread_ts || event.ts });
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
            const result = await next(req);
            inputTokens += result.usage?.inputTokens ?? 0;
            thoughtsTokens += result.usage?.thoughtsTokens ?? 0;
            outputTokens += result.usage?.outputTokens ?? 0;
            return result;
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
