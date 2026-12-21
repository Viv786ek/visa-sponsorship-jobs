import { cleanDeep, cleanText } from './text';

describe('cleanText', () => {
  it('drops half characters and null bytes but keeps real text', () => {
    expect(cleanText('Join us \uD83D')).toBe('Join us ');
    expect(cleanText('\uDE80 launch')).toBe(' launch');
    expect(cleanText('a\u0000b\tc\nd')).toBe('ab\tc\nd');
    expect(cleanText('Zürich 🚀 東京')).toBe('Zürich 🚀 東京');
  });

  it('cleans nested values and leaves dates alone', () => {
    const at = new Date();
    expect(cleanDeep({ a: ['x\u0000'], b: { c: 'y\uD83D' }, at, n: 1, z: null })).toEqual({ a: ['x'], b: { c: 'y' }, at, n: 1, z: null });
  });
});
