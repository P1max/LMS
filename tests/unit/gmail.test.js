describe('отправка писем через Gmail API', () => {
  let gmail;
  beforeEach(() => {
    jest.resetModules();
    Object.assign(process.env, { GMAIL_CLIENT_ID: 'id', GMAIL_CLIENT_SECRET: 'secret', GMAIL_REFRESH_TOKEN: 'refresh' });
    gmail = require('../../server/services/gmail');
  });
  afterEach(() => {
    jest.restoreAllMocks();
    for (const key of ['GMAIL_CLIENT_ID', 'GMAIL_CLIENT_SECRET', 'GMAIL_REFRESH_TOKEN']) delete process.env[key];
  });

  test('письмо с кириллицей кодируется в base64url по RFC 822', async () => {
    const raw = await gmail.rawMessage({ from: 'Семестр <me@gmail.com>', to: 'student@semester.test', subject: 'Код регистрации', text: 'Код: 123456' });
    expect(raw).not.toMatch(/[+/=]/);
    const message = Buffer.from(raw, 'base64url').toString();
    expect(message).toMatch(/^From: =\?UTF-8\?B\?.+\?= <me@gmail\.com>$/m);
    expect(message).toContain('To: student@semester.test');
    expect(message).toContain(Buffer.from('Код: 123456').toString('base64'));
  });

  test('берёт access-токен по refresh-токену, кэширует его и отправляет письмо', async () => {
    const fetch = jest.spyOn(global, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify({ access_token: 'access', expires_in: 3600 })))
      .mockResolvedValue(new Response('{}'));
    const mail = { from: 'me@gmail.com', to: 'student@semester.test', subject: 'Код', text: '123456' };
    await gmail.sendViaGmail(mail);
    await gmail.sendViaGmail(mail);
    expect(fetch).toHaveBeenCalledTimes(3);
    expect(fetch.mock.calls[0][0]).toBe('https://oauth2.googleapis.com/token');
    expect(fetch.mock.calls[1][1].headers.Authorization).toBe('Bearer access');
    expect(JSON.parse(fetch.mock.calls[2][1].body).raw).toEqual(expect.any(String));
  });

  test('отозванный refresh-токен даёт понятную ошибку', async () => {
    jest.spyOn(global, 'fetch').mockResolvedValue(new Response(JSON.stringify({ error: 'invalid_grant' }), { status: 400 }));
    await expect(gmail.sendViaGmail({ from: 'a@gmail.com', to: 'b@x.test', subject: 's', text: 't' }))
      .rejects.toMatchObject({ code: 'GMAIL_AUTH', message: expect.stringContaining('invalid_grant') });
  });
});
