import { fileToken, readFileToken } from './file-token';

const secret = 's'.repeat(32);

describe('file download links', () => {
  const token = fileToken('users/u1/resumes/a.pdf', 'a.pdf', 300, secret, 1000);

  it('opens the file it was made for', () => expect(readFileToken(token, secret, 2000)).toEqual({ key: 'users/u1/resumes/a.pdf', name: 'a.pdf' }));
  it('expires', () => expect(readFileToken(token, secret, 1000 + 300_000)).toBeNull());
  it('cannot be changed to another file', () => {
    const other = Buffer.from(JSON.stringify({ key: 'users/u2/resumes/b.pdf', name: 'b.pdf', exp: 9e15 })).toString('base64url');
    expect(readFileToken(`${other}.${token.split('.')[1]}`, secret, 2000)).toBeNull();
    expect(readFileToken(token, 'x'.repeat(32), 2000)).toBeNull();
    expect(readFileToken('nonsense', secret)).toBeNull();
  });
});
