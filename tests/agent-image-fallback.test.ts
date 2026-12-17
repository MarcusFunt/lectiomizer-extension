import { describe, expect, it } from 'vitest';
import { runTurn, userMessage, withoutFiles } from '@/lib/agent/agent';

const runTool = async () => ({ ok: true, text: '', label: '' });
const answer = { type: 'response.output_item.done', item: { type: 'message', id: 'm', content: [{ type: 'output_text', text: 'Svar' }] } };

describe('image fallback', () => {
  it('leaves text-only tool results untouched', () => {
    const input = [{ type: 'function_call_output', output: [{ type: 'input_text', text: 'Result' }] }];
    expect(withoutFiles(input)).toBe(false);
    expect(input[0].output).toEqual([{ type: 'input_text', text: 'Result' }]);
  });

  it('does not drop an image for an unrelated bad request', async () => {
    const error = Object.assign(new Error('Invalid parameter: temperature'), { kind: 'unsupported', status: 400, param: 'temperature' });
    let calls = 0;
    const stream = async function* () {
      if (++calls === 1) throw error;
      yield answer;
    };
    await expect(runTurn({ input: [userMessage('Se', ['data:image/png;base64,abc'])], stream, runTool })).rejects.toBe(error);
    expect(calls).toBe(1);
  });

  it('reports when an image is omitted after a confirmed image refusal', async () => {
    let calls = 0;
    const stream = async function* () {
      if (++calls === 1) throw Object.assign(new Error('Image input is not supported'), { kind: 'unsupported', status: 400, param: 'image_url' });
      yield answer;
    };
    const input = [userMessage('Se', ['data:image/png;base64,abc'])];
    const parts = await runTurn({ input, stream, runTool });
    expect(calls).toBe(2);
    expect(parts.some(p => p.type === 'notice' && /billede/i.test(p.text))).toBe(true);
    expect(JSON.stringify(input)).not.toContain('base64,abc');
  });
});
