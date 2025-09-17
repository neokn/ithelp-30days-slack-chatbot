import 'dotenv/config';
import slackBolt from '@slack/bolt';
import { genkit, z } from 'genkit';
import { googleAI } from '@genkit-ai/google-genai';
import { startFlowServer } from '@genkit-ai/express';
import { runFlow } from 'genkit/beta/client';

async function startSlackBolt() {
  const app = new slackBolt.App({
    token: process.env['SLACK_BOT_TOKEN']!,
    appToken: process.env['SLACK_APP_TOKEN']!,
    socketMode: true,
  });

  app.event('app_mention', async ({ event, say }) => {
    const response = await runFlow({
      url: 'http://127.0.0.1:3400/chatFlow',
      input: event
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

  const chatFlow = ai.defineFlow(
    {
      name: 'chatFlow',
      inputSchema: z.object({
        text: z.string(),
        user: z.string(),
        ts: z.string(),
      }),
    },
    async ({ user, ts, text }) => (await ai.generate({
      model: googleAI.model('gemini-2.5-flash-lite'),
      system: `
        You are a helpful AI assistant operating as a Slack bot. 
        Your Slack ID is U09BASU9P6K.
        The user who mentioned you is the one you must address in your reply.

        You will recived a message from a user in a Slack channel. format is <USER_ID>@<TIMESTAMP>: <MESSAGE>.

        **Your Response Style:**
        * Be helpful, friendly, and conversational.
        * When you finish your response, tag the user who originally mentioned you using their User ID, the format is <@USER_ID>.
        * Always maintain a natural, human-like tone while being clear that you're an AI assistant.

        Remember: You are not just executing commands; you are participating in conversations as a helpful team member.
      `,
      prompt: `${user}@${ts}: ${text}`,
    })).text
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
