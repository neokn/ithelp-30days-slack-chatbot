import 'dotenv/config';
import slackBolt from '@slack/bolt';
import { streamFlow } from 'genkit/beta/client';
import { formatMessages } from './slack/messageHandler.js';
import slackifyMarkdown from 'slackify-markdown';

const thinkingEmojis = ['🤔', '🧠', '💭', '💡'];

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
      blocks: [{type: 'context', elements: [{type: 'mrkdwn', text: `Thinking...`}]}],
      text: `Thinking...`,
    });

    const getEmoji = () => {
      return thinkingEmojis[Math.floor(Math.random() * thinkingEmojis.length)];
    }
  
    let thinkingInterval: NodeJS.Timeout | null = null;
  
    thinkingInterval = setInterval((async () => {
      try {
        await client.chat.update({
          channel: event.channel,
          text: `Thinking...`,
          blocks: [{type: 'context', elements: [{type: 'mrkdwn', text: `${getEmoji()} Thinking...`}]}],
          ts: reasoningMessageTs!
        });
      } catch {
        // ignore
      }
    }), 1000);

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
          if (thinkingInterval) {
            clearInterval(thinkingInterval);
            thinkingInterval = null;
          }
          await client.chat.update({
            channel: event.channel,
            text: slackifyMarkdown(accumulatedReasoning),
            blocks: [{type: 'context', elements: [{type: 'mrkdwn', text: slackifyMarkdown(accumulatedReasoning)}]}],
            ts: reasoningMessageTs!
          });
        } catch (reasoningError) {
          console.log("accumulatedReasoning: ", accumulatedReasoning);
          console.error('Error sending/updating reasoning to Slack:', reasoningError);
        }
      }

      // Get final response
      const response = await result.output;

      console.log("response: ", JSON.stringify(response, null, 2));

      if (response.text.blocks) {
        response.text.blocks = [{
          type: 'section',
          text: {
            type: 'mrkdwn',
            text: slackifyMarkdown(response.text.text)
          }
        }];
      }

      response.text.blocks.push(
      {
        "type": "divider"
      });
      response.text.blocks.push({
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
      });
      response.text.blocks.push({
        "type": "section",
        "text": {
          "type": "mrkdwn",
          "text": `<${process.env['LANGFUSE_URL']}/project/${process.env['LANGFUSE_PROJECT_ID']}/traces?peek=${response.traceId}|${response.traceId}>`
        }
      });

      // Send final response with usage stats
      await say({
        ...response.text,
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
