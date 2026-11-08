import { googleAI } from '@genkit-ai/google-genai';
import { modelActionMetadata, z, type ActionMetadata, type ModelReference, type GenerateRequest } from 'genkit';
import openAICompatible, { defineCompatOpenAIModel, compatOaiModelRef, ChatCompletionCommonConfigSchema } from '@genkit-ai/compat-oai';
import { OpenAI } from 'openai';
import type { GenkitPluginV2 } from 'genkit/plugin';
import type { ChatCompletionCreateParams } from 'openai/resources/index.mjs';

const LiteLlmConfigSchema = ChatCompletionCommonConfigSchema.extend({
    store: z.boolean().optional(),
});

const geminiModelRef = (name: string, namespace: string): ModelReference<typeof LiteLlmConfigSchema> => compatOaiModelRef({
    ...googleAI.model(name),
    namespace: namespace,
    configSchema: LiteLlmConfigSchema,
});

export const liteLlm = (params?: {apiKey?: string, url?: string}): GenkitPluginV2 => {
    const namespace = 'litellm'
    return openAICompatible({
        name: namespace,
        apiKey: params?.apiKey ?? process.env['LITELLM_API_KEY'],
        baseURL: params?.url ?? process.env['LITELLM_API_URL'],
        resolver: (client: OpenAI, actionType: string, actionName: string) => (actionType === 'model')
            ? defineCompatOpenAIModel({
                name: actionName,
                client: client,
                modelRef: geminiModelRef(actionName, namespace),
            })
            : undefined,
        listActions: async (client: OpenAI): Promise<ActionMetadata[]> => await client.models.list()
            .then(res => res.data.map(m => modelActionMetadata(geminiModelRef(m.id, namespace)))),
    });
};
