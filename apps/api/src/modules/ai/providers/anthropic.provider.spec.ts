import { createServer } from 'http';
import type { AddressInfo } from 'net';
import type { AppConfig } from '../../../config/config.service';
import { AnthropicProvider } from './anthropic.provider';

describe('Claude provider', () => {
  it('sends only parameters current models accept and reads text after a thinking block', async () => {
    let sent: Record<string, unknown> = {};
    const server = createServer((req, res) => {
      let body = '';
      req.on('data', (c) => (body += c)).on('end', () => {
        sent = JSON.parse(body);
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify({ id: 'm', type: 'message', role: 'assistant', model: 'x', stop_reason: 'end_turn', content: [{ type: 'thinking', thinking: '', signature: 's' }, { type: 'text', text: '{"ok":true}' }], usage: { input_tokens: 1, output_tokens: 2 } }));
      });
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    process.env.ANTHROPIC_BASE_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    try {
      const env: Record<string, string> = { ANTHROPIC_API_KEY: 'test', ANTHROPIC_MODEL: 'claude-sonnet-5-5' };
      const provider = new AnthropicProvider({ get: (k: string) => env[k] } as unknown as AppConfig);
      const out = await provider.complete({ system: 's', user: 'u', json: true, temperature: 0.6, maxTokens: 1000 });
      expect(out.text).toBe('{"ok":true}');
      expect(sent).not.toHaveProperty('temperature');
      expect(sent.max_tokens).toBe(9000);
    } finally {
      delete process.env.ANTHROPIC_BASE_URL;
      server.close();
    }
  });
});
