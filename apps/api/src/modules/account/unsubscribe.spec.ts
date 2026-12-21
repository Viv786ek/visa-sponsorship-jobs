import { readUnsubscribeToken, unsubscribeToken } from './unsubscribe';

describe('unsubscribe links', () => {
  const token = unsubscribeToken('user1', 'secret-a');
  it('name the user they were made for', () => expect(readUnsubscribeToken(token, 'secret-a')).toBe('user1'));
  it.each([
    ['another user', token.replace('user1', 'user2'), 'secret-a'],
    ['another secret', token, 'secret-b'],
    ['no signature', 'user1.', 'secret-a'],
    ['nonsense', '', 'secret-a'],
  ])('refuse %s', (_n, t, secret) => expect(readUnsubscribeToken(t, secret)).toBeNull());
});
