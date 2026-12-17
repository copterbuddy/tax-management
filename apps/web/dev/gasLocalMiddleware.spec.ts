import { EventEmitter } from 'node:events';
import { createGasLocalMiddleware } from './gasLocalMiddleware';

interface MockRes {
  statusCode: number;
  headers: Record<string, string>;
  body: string;
  setHeader(k: string, v: string): void;
  end(chunk?: string): void;
}

function invokeMiddleware(
  mw: ReturnType<typeof createGasLocalMiddleware>,
  method: string,
  url: string,
  body?: unknown,
): Promise<{ statusCode: number; json: Record<string, unknown>; nextCalled: boolean }> {
  return new Promise((resolve) => {
    const req = new EventEmitter() as EventEmitter & { method: string; url: string };
    req.method = method;
    req.url = url;
    let nextCalled = false;

    const res: MockRes = {
      statusCode: 200,
      headers: {},
      body: '',
      setHeader(k, v) {
        this.headers[k.toLowerCase()] = v;
      },
      end(chunk = '') {
        this.body += chunk;
        resolve({
          statusCode: this.statusCode,
          json: this.body ? (JSON.parse(this.body) as Record<string, unknown>) : {},
          nextCalled,
        });
      },
    };

    mw(req as never, res as never, () => {
      nextCalled = true;
      resolve({ statusCode: res.statusCode, json: {}, nextCalled });
    });

    if (body !== undefined) {
      req.emit('data', Buffer.from(JSON.stringify(body)));
    }
    req.emit('end');
  });
}

describe('gasLocalMiddleware integration (Task 9.1)', () => {
  it('supports signup -> login -> trades.create -> bootstrap.loadAll happy path', async () => {
    const mw = createGasLocalMiddleware();

    const signup = await invokeMiddleware(mw, 'POST', '/__gas_api', {
      action: 'auth.signup',
      payload: { email: 'alice@example.com', password: 'Password123!', displayName: 'Alice' },
    });
    expect(signup.statusCode).toBe(200);
    expect(signup.json.ok).toBe(true);

    const login = await invokeMiddleware(mw, 'POST', '/__gas_api', {
      action: 'auth.login',
      payload: { email: 'alice@example.com', password: 'Password123!' },
    });
    const loginData = login.json.data as { token: string };
    expect(login.json.ok).toBe(true);
    expect(loginData.token).toBeTruthy();

    const create = await invokeMiddleware(mw, 'POST', '/__gas_api', {
      action: 'trades.create',
      token: loginData.token,
      payload: {
        id: 't1',
        date: '2026-01-10',
        symbol: 'AAPL',
        type: 'BUY',
        provider: 'Dime',
        quantity: 10,
        priceUSD: 150,
        commissionUSD: 1,
        exchangeFeeUSD: 0,
        tafFeeUSD: 0,
        commissionRebateUSD: 0,
        vatUSD: 0,
      },
    });
    expect(create.json.ok).toBe(true);

    const boot = await invokeMiddleware(mw, 'POST', '/__gas_api', {
      action: 'bootstrap.loadAll',
      token: loginData.token,
      payload: {},
    });
    expect(boot.json.ok).toBe(true);
    const bootData = boot.json.data as { trades: Array<{ id: string }> };
    expect(bootData.trades.map((t) => t.id)).toEqual(['t1']);
  });

  it('returns VALIDATION_ERROR on invalid trade and UNAUTHORIZED on bad token', async () => {
    const mw = createGasLocalMiddleware();

    const unauth = await invokeMiddleware(mw, 'POST', '/__gas_api', {
      action: 'bootstrap.loadAll',
      token: 'bad-token',
      payload: {},
    });
    expect(unauth.json.ok).toBe(false);
    expect((unauth.json.error as { code: string }).code).toBe('UNAUTHORIZED');

    const signup = await invokeMiddleware(mw, 'POST', '/__gas_api', {
      action: 'auth.signup',
      payload: { email: 'bob@example.com', password: 'Password123!', displayName: 'Bob' },
    });
    const token = (signup.json.data as { token: string }).token;

    const invalid = await invokeMiddleware(mw, 'POST', '/__gas_api', {
      action: 'trades.create',
      token,
      payload: { id: 'bad', date: '1999-01-01', symbol: 'AAPL' },
    });
    expect(invalid.json.ok).toBe(false);
    expect((invalid.json.error as { code: string }).code).toBe('VALIDATION_ERROR');
  });

  it('isolates data across multiple users in the same in-memory store', async () => {
    const mw = createGasLocalMiddleware();

    const u1 = await invokeMiddleware(mw, 'POST', '/__gas_api', {
      action: 'auth.signup',
      payload: { email: 'u1@example.com', password: 'Password123!', displayName: 'U1' },
    });
    const u2 = await invokeMiddleware(mw, 'POST', '/__gas_api', {
      action: 'auth.signup',
      payload: { email: 'u2@example.com', password: 'Password123!', displayName: 'U2' },
    });
    const t1 = (u1.json.data as { token: string }).token;
    const t2 = (u2.json.data as { token: string }).token;

    await invokeMiddleware(mw, 'POST', '/__gas_api', {
      action: 'trades.create',
      token: t1,
      payload: {
        id: 'u1-trade',
        date: '2026-01-10',
        symbol: 'MSFT',
        type: 'BUY',
        provider: 'Dime',
        quantity: 5,
        priceUSD: 300,
        commissionUSD: 0,
        exchangeFeeUSD: 0,
        tafFeeUSD: 0,
        commissionRebateUSD: 0,
        vatUSD: 0,
      },
    });

    const u2Boot = await invokeMiddleware(mw, 'POST', '/__gas_api', {
      action: 'bootstrap.loadAll',
      token: t2,
      payload: {},
    });
    expect((u2Boot.json.data as { trades: unknown[] }).trades).toEqual([]);
  });
});
