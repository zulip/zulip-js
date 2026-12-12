const http = require('http');
const chai = require('chai');
const sinon = require('sinon');
const zulip = require('../lib/index');
const helper = require('../lib/helper');

const { expect } = chai;

function readRequestBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

describe('Helper and native fetch/FormData integration', () => {
  it('does not pollute global fetch, FormData, or Headers on import', () => {
    const before = {
      fetch: globalThis.fetch,
      FormData: globalThis.FormData,
      Headers: globalThis.Headers,
      Request: globalThis.Request,
      Response: globalThis.Response,
      getSetCookie: globalThis.Headers.prototype.getSetCookie,
    };

    const indexPath = require.resolve('../lib/index');
    const helperPath = require.resolve('../lib/helper');
    const savedIndex = require.cache[indexPath];
    const savedHelper = require.cache[helperPath];

    try {
      delete require.cache[indexPath];
      delete require.cache[helperPath];
      // eslint-disable-next-line global-require
      require('../lib/index');

      expect(globalThis.fetch).to.equal(before.fetch);
      expect(globalThis.FormData).to.equal(before.FormData);
      expect(globalThis.Headers).to.equal(before.Headers);
      expect(globalThis.Request).to.equal(before.Request);
      expect(globalThis.Response).to.equal(before.Response);
      expect(globalThis.Headers.prototype.getSetCookie).to.equal(
        before.getSetCookie,
      );
      expect(typeof globalThis.Headers.prototype.getSetCookie).to.equal(
        'function',
      );
    } finally {
      if (savedIndex) {
        require.cache[indexPath] = savedIndex;
      }
      if (savedHelper) {
        require.cache[helperPath] = savedHelper;
      }
    }
  });

  it('delegates fetch without binding to helper and constructs native FormData', async () => {
    let observedThis;
    const responseStub = { ok: true };
    const fetchStub = sinon
      .stub(globalThis, 'fetch')
      .callsFake(function fake() {
        observedThis = this;
        return Promise.resolve(responseStub);
      });

    try {
      const result = await helper.fetch('https://example.com/test', {
        method: 'GET',
      });
      expect(result).to.equal(responseStub);
      expect(
        fetchStub.calledOnceWithExactly('https://example.com/test', {
          method: 'GET',
        }),
      ).to.equal(true);
      expect(observedThis).to.not.equal(helper);

      const form = new helper.FormData();
      expect(form).to.be.an.instanceOf(globalThis.FormData);
    } finally {
      fetchStub.restore();
    }
  });

  it('throws a descriptive error if global fetch or FormData is unavailable', () => {
    const origFetch = globalThis.fetch;
    const origFormData = globalThis.FormData;

    try {
      globalThis.fetch = undefined;
      expect(() => helper.fetch('https://example.com')).to.throw(
        'Global fetch is not available in this environment.',
      );

      globalThis.FormData = undefined;
      expect(() => new helper.FormData()).to.throw(
        'Global FormData is not available in this environment.',
      );
    } finally {
      globalThis.fetch = origFetch;
      globalThis.FormData = origFormData;
    }
  });

  it('works end-to-end with native fetch, FormData, and Headers.getSetCookie()', async () => {
    const received = [];
    const server = http.createServer(async (req, res) => {
      const body = await readRequestBody(req);
      received.push({
        method: req.method,
        url: req.url,
        headers: req.headers,
        body,
      });

      if (req.url === '/api/v1/fetch_api_key' && req.method === 'POST') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            result: 'success',
            msg: '',
            api_key: 'native-test-key',
          }),
        );
        return;
      }

      if (req.url === '/api/v1/messages' && req.method === 'POST') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ result: 'success', msg: '', id: 101 }));
        return;
      }

      if (req.url.startsWith('/api/v1/users?') && req.method === 'GET') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ result: 'success', msg: '', members: [] }));
        return;
      }

      if (req.url === '/login' && req.method === 'GET') {
        res.writeHead(200, {
          'Content-Type': 'application/json',
          'Set-Cookie': 'authedSession=secret123; Path=/; HttpOnly',
        });
        res.end(JSON.stringify({ ok: true }));
        return;
      }

      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ result: 'error', msg: 'Not found' }));
    });
    server.keepAliveTimeout = 1;

    await new Promise((resolve) => {
      server.listen(0, '127.0.0.1', resolve);
    });

    try {
      const { port } = server.address();
      const realm = `http://127.0.0.1:${port}`;
      const z = await zulip({
        username: 'user@example.com',
        password: 'password123',
        realm,
      });

      const sendRes = await z.messages.send({
        to: ['general'],
        type: 'stream',
        topic: 'testing',
        content: 'hello from native fetch',
      });
      expect(sendRes).to.deep.equal({ result: 'success', msg: '', id: 101 });

      const usersRes = await z.users.retrieve({
        client_gravatar: false,
      });
      expect(usersRes).to.deep.equal({
        result: 'success',
        msg: '',
        members: [],
      });

      const loginRes = await globalThis.fetch(`${realm}/login`);
      const [authedSession] = loginRes.headers.getSetCookie()[0].split('; ');
      expect(authedSession).to.equal('authedSession=secret123');

      expect(received[0].headers['content-type']).to.include(
        'multipart/form-data; boundary=',
      );
      expect(received[0].body).to.include('name="username"');
      expect(received[0].body).to.include('user@example.com');
      expect(received[0].body).to.include('name="password"');
      expect(received[0].body).to.include('password123');

      const expectedAuth = `Basic ${Buffer.from(
        'user@example.com:native-test-key',
      ).toString('base64')}`;
      expect(received[1].headers.authorization).to.equal(expectedAuth);
      expect(received[1].headers['content-type']).to.include(
        'multipart/form-data; boundary=',
      );
      expect(received[1].body).to.include('["general"]');
      expect(received[1].body).to.include('hello from native fetch');

      expect(received[2].headers.authorization).to.equal(expectedAuth);
      expect(received[2].url).to.equal('/api/v1/users?client_gravatar=false');
    } finally {
      const closePromise = new Promise((resolve) => {
        server.close(resolve);
      });
      if (typeof server.closeAllConnections === 'function') {
        server.closeAllConnections();
      }
      await closePromise;
    }
  });
});
