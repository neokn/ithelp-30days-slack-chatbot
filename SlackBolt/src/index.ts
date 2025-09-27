import 'dotenv/config';
import slackBolt from '@slack/bolt';
import { streamFlow } from 'genkit/beta/client';
import { formatMessages } from './slack/messageHandler.js';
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

    try {
      const messages = await formatMessages(event, client);
      const genkitUrl = process.env['GENKIT_SERVICE_URL'] || 'http://127.0.0.1:3400';

      // Stream GenKit service response
      const result = streamFlow({
        url: `${genkitUrl}/chatFlow`,
        input: { messages }
      });

      let accumulatedReasoning = '';

      // Process streaming reasoning chunks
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

      // Get final response
      const response = await result.output;

      // Send final response with usage stats
      await say({
        text: response.text,
        blocks: [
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
                        "text": "input tokens: " + (response.usage?.inputTokens || 0)
                      }
                    ]
                  },
                  {
                    "type": "rich_text_section",
                    "elements": [
                      {
                        "type": "text",
                        "text": "thoughts tokens: " + (response.usage?.thoughtsTokens || 0)
                      }
                    ]
                  },
                  {
                    "type": "rich_text_section",
                    "elements": [
                      {
                        "type": "text",
                        "text": "output tokens: " + (response.usage?.outputTokens || 0)
                      }
                    ]
                  }
                ]
              }
            ]
          }
        ],
        thread_ts: event.thread_ts || event.ts
      });
    } catch (error) {
      console.error('Error processing app mention:', error);

      await client.chat.update({
        channel: event.channel,
        text: 'Sorry, I encountered an error while processing your request. Please try again later.',
        ts: reasoningMessageTs!
      });
    }
  });

  await app.start();
  console.log('Slack Bot service started');
}

await startSlackBolt().catch(console.error);
