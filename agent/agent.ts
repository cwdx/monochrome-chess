import { defineAgent } from 'eve'

export default defineAgent({
  model: 'openai/gpt-oss-20b',
  reasoning: 'low',
  modelOptions: { providerOptions: { gateway: { models: ['alibaba/qwen3.5-flash'] } } },
  limits: {
    sessionTimeoutMs: 30 * 60_000,
    sessionUsage: ({ total }) => total.inputTokens > 60_000 || total.outputTokens > 8_000,
  },
})
