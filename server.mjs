import http from 'node:http';
import { createClient } from '@supabase/supabase-js';

const PORT = Number(process.env.PORT || 4000);
const SUPABASE_URL = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '';
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '';
const FRONTEND_ORIGIN = process.env.FRONTEND_ORIGIN || '*';

function createScopedClient(token) {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
    throw new Error('SUPABASE_URL and SUPABASE_ANON_KEY must be configured on the backend.');
  }
  return createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
    ...(token ? { global: { headers: { Authorization: `Bearer ${token}` } } } : {}),
  });
}

function sendJson(res, status, payload) {
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': FRONTEND_ORIGIN,
    'Access-Control-Allow-Methods': 'GET,POST,PATCH,DELETE,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  });
  if (status === 204) {
    res.end();
    return;
  }
  res.end(JSON.stringify(payload));
}

async function readBody(req) {
  if (req.body && typeof req.body === 'object') {
    return req.body;
  }
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString('utf8');
  return raw ? JSON.parse(raw) : {};
}

function getBearerToken(req) {
  const header = req.headers.authorization || '';
  if (header.startsWith('Bearer ')) return header.slice(7).trim();
  return null;
}

async function requireAuth(req) {
  const token = getBearerToken(req);
  if (!token) throw Object.assign(new Error('Missing authorization token.'), { status: 401 });
  const supabase = createScopedClient(token);
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user) {
    throw Object.assign(new Error('Invalid or expired session token.'), { status: 401 });
  }
  return { supabase, user: data.user };
}

function mapProfile(data) {
  return {
    id: data.id,
    email: data.email ?? '',
    displayName: data.display_name,
    defaultCurrency: data.default_currency,
    defaultTimezone: data.default_timezone,
    theme: data.theme,
    defaultSession: data.default_session,
    defaultTimeframe: data.default_timeframe,
    importPreferences: data.import_preferences,
    createdAt: data.created_at,
    updatedAt: data.updated_at,
  };
}

function mapAccount(r) {
  return {
    id: r.id,
    userId: r.user_id,
    name: r.name,
    broker: r.broker ?? '',
    accountNumber: r.account_number ?? '',
    currency: r.currency,
    initialBalance: Number(r.initial_balance ?? 0),
    isDefault: Boolean(r.is_default),
    notes: r.notes ?? '',
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function mapInstrument(r) {
  return {
    id: r.id,
    userId: r.user_id,
    symbol: r.symbol,
    name: r.name ?? '',
    category: r.category ?? 'forex',
    contractSize: Number(r.contract_size ?? 100000),
    tickSize: Number(r.tick_size ?? 0.0001),
    tickValue: Number(r.tick_value ?? 10),
    quoteCurrency: r.quote_currency ?? 'USD',
    pipDigits: Number(r.pip_digits ?? 4),
    isCustom: Boolean(r.is_custom),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function mapStrategy(r) {
  return {
    id: r.id,
    userId: r.user_id,
    name: r.name,
    description: r.description ?? '',
    category: r.category ?? 'Custom',
    rules: r.rules ?? '',
    isDefault: Boolean(r.is_default),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function mapScreenshot(s) {
  return {
    id: s.id,
    userId: s.user_id,
    tradeId: s.trade_id,
    label: s.label,
    fileName: s.file_name,
    storagePath: s.storage_path,
    dataUrl: s.data_url,
    caption: s.caption,
    createdAt: s.created_at,
  };
}

function mapTrade(row, screenshots = []) {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    accountId: String(row.account_id),
    tradeId: String(row.trade_id),
    brokerTradeId: row.broker_trade_id ?? null,
    importId: row.import_id ?? null,
    instrumentId: row.instrument_id ?? null,
    symbol: String(row.symbol),
    tradeDate: String(row.trade_date),
    tradingSession: row.trading_session ?? 'London',
    customSession: row.custom_session ?? null,
    timeframe: row.timeframe ?? '15M',
    customTimeframe: row.custom_timeframe ?? null,
    tradeType: row.trade_type ?? 'Buy',
    lots: Number(row.lots),
    entryTime: String(row.entry_time),
    exitTime: row.exit_time ?? null,
    entryPrice: Number(row.entry_price),
    exitPrice: row.exit_price !== null && row.exit_price !== undefined ? Number(row.exit_price) : null,
    strategyId: row.strategy_id ?? null,
    setupName: row.setup_name ?? null,
    stopLoss: row.stop_loss !== null && row.stop_loss !== undefined ? Number(row.stop_loss) : null,
    takeProfit: row.take_profit !== null && row.take_profit !== undefined ? Number(row.take_profit) : null,
    riskAmount: row.risk_amount !== null && row.risk_amount !== undefined ? Number(row.risk_amount) : null,
    result: row.result ?? 'Breakeven',
    resultOverridden: Boolean(row.result_overridden),
    grossPnl: row.gross_pnl !== null && row.gross_pnl !== undefined ? Number(row.gross_pnl) : null,
    commission: Number(row.commission ?? 0),
    swap: Number(row.swap ?? 0),
    otherCosts: Number(row.other_costs ?? 0),
    netPnl: row.net_pnl !== null && row.net_pnl !== undefined ? Number(row.net_pnl) : null,
    pnlIsNetFromBroker: Boolean(row.pnl_is_net_from_broker),
    unrealizedPnl: row.unrealized_pnl !== null && row.unrealized_pnl !== undefined ? Number(row.unrealized_pnl) : null,
    status: row.status ?? 'Closed',
    screenshots,
    mistakeLesson: String(row.mistake_lesson ?? ''),
    followedRules: row.followed_rules === null || row.followed_rules === undefined ? null : Boolean(row.followed_rules),
    tags: Array.isArray(row.tags) ? row.tags : [],
    dedupHash: row.dedup_hash ?? null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function toDbTradePayload(userId, input) {
  const payload = { user_id: userId };
  const map = {
    accountId: 'account_id',
    tradeId: 'trade_id',
    brokerTradeId: 'broker_trade_id',
    importId: 'import_id',
    instrumentId: 'instrument_id',
    symbol: 'symbol',
    tradeDate: 'trade_date',
    tradingSession: 'trading_session',
    customSession: 'custom_session',
    timeframe: 'timeframe',
    customTimeframe: 'custom_timeframe',
    tradeType: 'trade_type',
    lots: 'lots',
    entryTime: 'entry_time',
    exitTime: 'exit_time',
    entryPrice: 'entry_price',
    exitPrice: 'exit_price',
    strategyId: 'strategy_id',
    setupName: 'setup_name',
    stopLoss: 'stop_loss',
    takeProfit: 'take_profit',
    riskAmount: 'risk_amount',
    result: 'result',
    resultOverridden: 'result_overridden',
    grossPnl: 'gross_pnl',
    commission: 'commission',
    swap: 'swap',
    otherCosts: 'other_costs',
    netPnl: 'net_pnl',
    pnlIsNetFromBroker: 'pnl_is_net_from_broker',
    unrealizedPnl: 'unrealized_pnl',
    status: 'status',
    mistakeLesson: 'mistake_lesson',
    followedRules: 'followed_rules',
    tags: 'tags',
    dedupHash: 'dedup_hash',
  };
  for (const [k, col] of Object.entries(map)) {
    if (input[k] !== undefined) payload[col] = input[k];
  }
  return payload;
}

function mapTransaction(r) {
  return {
    id: r.id,
    userId: r.user_id,
    transactionId: r.transaction_id,
    accountId: r.account_id,
    transactionDate: r.transaction_date,
    transactionType: r.transaction_type,
    amount: Number(r.amount),
    currency: r.currency,
    notes: r.notes ?? '',
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export default async function handler(req, res) {
  if (req.method === 'OPTIONS') {
    sendJson(res, 204, {});
    return;
  }

  const url = new URL(req.url || '/', `http://localhost:${PORT}`);
  const path = url.pathname;

  try {
    if (req.method === 'GET' && path === '/health') {
      sendJson(res, 200, {
        status: 'ok',
        service: 'ptt-trader-backend',
        supabaseConfigured: Boolean(SUPABASE_URL && SUPABASE_ANON_KEY),
      });
      return;
    }

    if (req.method === 'POST' && path === '/api/auth/signin') {
      const { email, password } = await readBody(req);
      const supabase = createScopedClient(null);
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error || !data.session || !data.user) {
        sendJson(res, 401, { error: error?.message || 'Sign in failed.' });
        return;
      }
      sendJson(res, 200, {
        token: data.session.access_token,
        session: {
          userId: data.user.id,
          email: data.user.email ?? email,
          displayName: data.user.user_metadata?.display_name || email.split('@')[0],
        },
      });
      return;
    }

    if (req.method === 'POST' && path === '/api/auth/signup') {
      const { email, password, displayName } = await readBody(req);
      const supabase = createScopedClient(null);
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: { data: { display_name: displayName } },
      });
      if (error || !data.user) {
        sendJson(res, 400, { error: error?.message || 'Sign up failed.' });
        return;
      }
      if (!data.session) {
        sendJson(res, 400, { error: 'Account created. Verify your email before signing in.' });
        return;
      }
      sendJson(res, 201, {
        token: data.session.access_token,
        session: {
          userId: data.user.id,
          email: data.user.email ?? email,
          displayName: displayName || email.split('@')[0],
        },
      });
      return;
    }

    const { supabase, user } = await requireAuth(req);

    if (req.method === 'GET' && path === '/api/auth/session') {
      sendJson(res, 200, {
        userId: user.id,
        email: user.email ?? '',
        displayName: user.user_metadata?.display_name || user.email?.split('@')[0] || 'Trader',
      });
      return;
    }

    if (req.method === 'POST' && path === '/api/auth/password') {
      const { newPassword } = await readBody(req);
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw new Error(error.message);
      sendJson(res, 204, {});
      return;
    }

    if (req.method === 'DELETE' && path === '/api/auth/account') {
      const { error } = await supabase.rpc('delete_own_account');
      if (error) throw new Error(error.message);
      sendJson(res, 204, {});
      return;
    }

    if (path === '/api/profile') {
      if (req.method === 'GET') {
        const { data, error } = await supabase.from('user_profiles').select('*').eq('id', user.id).single();
        if (error) throw new Error(error.message);
        sendJson(res, 200, mapProfile(data));
        return;
      }
      if (req.method === 'PATCH') {
        const patch = await readBody(req);
        const payload = {};
        if (patch.displayName !== undefined) payload.display_name = patch.displayName;
        if (patch.defaultCurrency !== undefined) payload.default_currency = patch.defaultCurrency;
        if (patch.defaultTimezone !== undefined) payload.default_timezone = patch.defaultTimezone;
        if (patch.theme !== undefined) payload.theme = patch.theme;
        if (patch.defaultSession !== undefined) payload.default_session = patch.defaultSession;
        if (patch.defaultTimeframe !== undefined) payload.default_timeframe = patch.defaultTimeframe;
        if (patch.importPreferences !== undefined) payload.import_preferences = patch.importPreferences;
        const { data, error } = await supabase.from('user_profiles').update(payload).eq('id', user.id).select('*').single();
        if (error) throw new Error(error.message);
        sendJson(res, 200, mapProfile(data));
        return;
      }
    }

    if (path === '/api/accounts') {
      if (req.method === 'GET') {
        const { data, error } = await supabase.from('trading_accounts').select('*').eq('user_id', user.id).order('created_at', { ascending: true });
        if (error) throw new Error(error.message);
        sendJson(res, 200, (data || []).map(mapAccount));
        return;
      }
      if (req.method === 'POST') {
        const body = await readBody(req);
        if (body.isDefault) {
          await supabase.from('trading_accounts').update({ is_default: false }).eq('user_id', user.id);
        }
        const { data, error } = await supabase.from('trading_accounts').insert({
          user_id: user.id,
          name: body.name,
          broker: body.broker ?? '',
          account_number: body.accountNumber ?? '',
          currency: body.currency ?? 'USD',
          initial_balance: body.initialBalance ?? 0,
          is_default: Boolean(body.isDefault),
          notes: body.notes ?? '',
        }).select('*').single();
        if (error) throw new Error(error.message);
        sendJson(res, 201, mapAccount(data));
        return;
      }
    }

    if (path.startsWith('/api/accounts/')) {
      const id = path.split('/')[3];
      if (req.method === 'PATCH') {
        const body = await readBody(req);
        if (body.isDefault) {
          await supabase.from('trading_accounts').update({ is_default: false }).eq('user_id', user.id);
        }
        const payload = {};
        if (body.name !== undefined) payload.name = body.name;
        if (body.broker !== undefined) payload.broker = body.broker;
        if (body.accountNumber !== undefined) payload.account_number = body.accountNumber;
        if (body.currency !== undefined) payload.currency = body.currency;
        if (body.initialBalance !== undefined) payload.initial_balance = body.initialBalance;
        if (body.isDefault !== undefined) payload.is_default = body.isDefault;
        if (body.notes !== undefined) payload.notes = body.notes;
        const { data, error } = await supabase.from('trading_accounts').update(payload).eq('id', id).eq('user_id', user.id).select('*').single();
        if (error) throw new Error(error.message);
        sendJson(res, 200, mapAccount(data));
        return;
      }
      if (req.method === 'DELETE') {
        const { error } = await supabase.from('trading_accounts').delete().eq('id', id).eq('user_id', user.id);
        if (error) throw new Error(error.message);
        sendJson(res, 204, {});
        return;
      }
    }

    if (path === '/api/instruments') {
      if (req.method === 'GET') {
        const { data, error } = await supabase.from('instruments').select('*').eq('user_id', user.id).order('symbol', { ascending: true });
        if (error) throw new Error(error.message);
        sendJson(res, 200, (data || []).map(mapInstrument));
        return;
      }
      if (req.method === 'POST') {
        const body = await readBody(req);
        const { data, error } = await supabase.from('instruments').insert({
          user_id: user.id,
          symbol: String(body.symbol).trim().toUpperCase(),
          name: body.name ?? '',
          category: body.category ?? 'forex',
          contract_size: body.contractSize ?? 100000,
          tick_size: body.tickSize ?? 0.0001,
          tick_value: body.tickValue ?? 10,
          quote_currency: body.quoteCurrency ?? 'USD',
          pip_digits: body.pipDigits ?? 4,
          is_custom: body.isCustom ?? true,
        }).select('*').single();
        if (error) throw new Error(error.message);
        sendJson(res, 201, mapInstrument(data));
        return;
      }
    }

    if (path.startsWith('/api/instruments/')) {
      const id = path.split('/')[3];
      if (req.method === 'PATCH') {
        const body = await readBody(req);
        const payload = {};
        if (body.symbol !== undefined) payload.symbol = String(body.symbol).trim().toUpperCase();
        if (body.name !== undefined) payload.name = body.name;
        if (body.category !== undefined) payload.category = body.category;
        if (body.contractSize !== undefined) payload.contract_size = body.contractSize;
        if (body.tickSize !== undefined) payload.tick_size = body.tickSize;
        if (body.tickValue !== undefined) payload.tick_value = body.tickValue;
        if (body.quoteCurrency !== undefined) payload.quote_currency = body.quoteCurrency;
        if (body.pipDigits !== undefined) payload.pip_digits = body.pipDigits;
        const { data, error } = await supabase.from('instruments').update(payload).eq('id', id).eq('user_id', user.id).select('*').single();
        if (error) throw new Error(error.message);
        sendJson(res, 200, mapInstrument(data));
        return;
      }
      if (req.method === 'DELETE') {
        const { error } = await supabase.from('instruments').delete().eq('id', id).eq('user_id', user.id);
        if (error) throw new Error(error.message);
        sendJson(res, 204, {});
        return;
      }
    }

    if (path === '/api/strategies') {
      if (req.method === 'GET') {
        const { data, error } = await supabase.from('trading_strategies').select('*').eq('user_id', user.id).order('name', { ascending: true });
        if (error) throw new Error(error.message);
        sendJson(res, 200, (data || []).map(mapStrategy));
        return;
      }
      if (req.method === 'POST') {
        const body = await readBody(req);
        const { data, error } = await supabase.from('trading_strategies').insert({
          user_id: user.id,
          name: String(body.name).trim(),
          description: body.description ?? '',
          category: body.category ?? 'Custom',
          rules: body.rules ?? '',
          is_default: Boolean(body.isDefault),
        }).select('*').single();
        if (error) throw new Error(error.message);
        sendJson(res, 201, mapStrategy(data));
        return;
      }
    }

    if (path.startsWith('/api/strategies/')) {
      const id = path.split('/')[3];
      if (req.method === 'PATCH') {
        const body = await readBody(req);
        const payload = {};
        if (body.name !== undefined) payload.name = String(body.name).trim();
        if (body.description !== undefined) payload.description = body.description;
        if (body.category !== undefined) payload.category = body.category;
        if (body.rules !== undefined) payload.rules = body.rules;
        if (body.isDefault !== undefined) payload.is_default = body.isDefault;
        const { data, error } = await supabase.from('trading_strategies').update(payload).eq('id', id).eq('user_id', user.id).select('*').single();
        if (error) throw new Error(error.message);
        sendJson(res, 200, mapStrategy(data));
        return;
      }
      if (req.method === 'DELETE') {
        const { error } = await supabase.from('trading_strategies').delete().eq('id', id).eq('user_id', user.id);
        if (error) throw new Error(error.message);
        sendJson(res, 204, {});
        return;
      }
    }

    if (path === '/api/trades') {
      if (req.method === 'GET') {
        const [{ data: trades, error: tErr }, { data: shots, error: sErr }] = await Promise.all([
          supabase.from('trades').select('*').eq('user_id', user.id).order('entry_time', { ascending: false }),
          supabase.from('trade_screenshots').select('*').eq('user_id', user.id),
        ]);
        if (tErr) throw new Error(tErr.message);
        if (sErr) throw new Error(sErr.message);
        const byTrade = new Map();
        for (const s of shots || []) {
          const list = byTrade.get(s.trade_id) || [];
          list.push(mapScreenshot(s));
          byTrade.set(s.trade_id, list);
        }
        sendJson(res, 200, (trades || []).map((row) => mapTrade(row, byTrade.get(row.id) || [])));
        return;
      }
      if (req.method === 'POST') {
        const body = await readBody(req);
        const { screenshots = [], ...rest } = body;
        const { data, error } = await supabase.from('trades').insert(toDbTradePayload(user.id, rest)).select('*').single();
        if (error) throw new Error(error.message);
        const savedShots = [];
        for (const s of screenshots) {
          const { data: shotRow, error: shotErr } = await supabase.from('trade_screenshots').insert({
            user_id: user.id,
            trade_id: data.id,
            label: s.label,
            file_name: s.fileName,
            storage_path: s.storagePath ?? null,
            data_url: s.dataUrl ?? null,
            caption: s.caption ?? null,
          }).select('*').single();
          if (shotErr) throw new Error(shotErr.message);
          savedShots.push(mapScreenshot(shotRow));
        }
        sendJson(res, 201, mapTrade(data, savedShots));
        return;
      }
    }

    if (path === '/api/trades/batch' && req.method === 'POST') {
      const { trades: inputs = [] } = await readBody(req);
      if (inputs.length === 0) {
        sendJson(res, 200, []);
        return;
      }
      const payloads = inputs.map(({ screenshots: _s, ...rest }) => toDbTradePayload(user.id, rest));
      const { data, error } = await supabase.from('trades').insert(payloads).select('*');
      if (error) throw new Error(error.message);
      sendJson(res, 201, (data || []).map((row) => mapTrade(row, [])));
      return;
    }

    if (path.match(/^\/api\/trades\/[^/]+\/screenshots$/) && req.method === 'POST') {
      const tradeId = path.split('/')[3];
      const s = await readBody(req);
      const { data, error } = await supabase.from('trade_screenshots').insert({
        user_id: user.id,
        trade_id: tradeId,
        label: s.label,
        file_name: s.fileName,
        storage_path: s.storagePath ?? null,
        data_url: s.dataUrl ?? null,
        caption: s.caption ?? null,
      }).select('*').single();
      if (error) throw new Error(error.message);
      sendJson(res, 201, mapScreenshot(data));
      return;
    }

    if (path.startsWith('/api/trades/')) {
      const id = path.split('/')[3];
      if (req.method === 'PATCH') {
        const body = await readBody(req);
        const { screenshots, ...rest } = body;
        const { data, error } = await supabase.from('trades').update(toDbTradePayload(user.id, rest)).eq('id', id).eq('user_id', user.id).select('*').single();
        if (error) throw new Error(error.message);
        let currentShots = [];
        if (screenshots !== undefined) {
          await supabase.from('trade_screenshots').delete().eq('trade_id', id).eq('user_id', user.id);
          for (const s of screenshots) {
            const { data: shotRow, error: shotErr } = await supabase.from('trade_screenshots').insert({
              user_id: user.id,
              trade_id: id,
              label: s.label,
              file_name: s.fileName,
              storage_path: s.storagePath ?? null,
              data_url: s.dataUrl ?? null,
              caption: s.caption ?? null,
            }).select('*').single();
            if (shotErr) throw new Error(shotErr.message);
            currentShots.push(mapScreenshot(shotRow));
          }
        } else {
          const { data: shotsData } = await supabase.from('trade_screenshots').select('*').eq('trade_id', id).eq('user_id', user.id);
          currentShots = (shotsData || []).map(mapScreenshot);
        }
        sendJson(res, 200, mapTrade(data, currentShots));
        return;
      }
      if (req.method === 'DELETE') {
        const { error } = await supabase.from('trades').delete().eq('id', id).eq('user_id', user.id);
        if (error) throw new Error(error.message);
        sendJson(res, 204, {});
        return;
      }
    }

    if (path.startsWith('/api/screenshots/') && req.method === 'DELETE') {
      const id = path.split('/')[3];
      const { error } = await supabase.from('trade_screenshots').delete().eq('id', id).eq('user_id', user.id);
      if (error) throw new Error(error.message);
      sendJson(res, 204, {});
      return;
    }

    if (path === '/api/transactions') {
      if (req.method === 'GET') {
        const { data, error } = await supabase.from('account_transactions').select('*').eq('user_id', user.id).order('transaction_date', { ascending: false });
        if (error) throw new Error(error.message);
        sendJson(res, 200, (data || []).map(mapTransaction));
        return;
      }
      if (req.method === 'POST') {
        const body = await readBody(req);
        const { data, error } = await supabase.from('account_transactions').insert({
          user_id: user.id,
          transaction_id: body.transactionId,
          account_id: body.accountId,
          transaction_date: body.transactionDate,
          transaction_type: body.transactionType,
          amount: body.amount,
          currency: body.currency,
          notes: body.notes ?? '',
        }).select('*').single();
        if (error) throw new Error(error.message);
        sendJson(res, 201, mapTransaction(data));
        return;
      }
    }

    if (path.startsWith('/api/transactions/')) {
      const id = path.split('/')[3];
      if (req.method === 'PATCH') {
        const body = await readBody(req);
        const payload = {};
        if (body.accountId !== undefined) payload.account_id = body.accountId;
        if (body.transactionDate !== undefined) payload.transaction_date = body.transactionDate;
        if (body.transactionType !== undefined) payload.transaction_type = body.transactionType;
        if (body.amount !== undefined) payload.amount = body.amount;
        if (body.currency !== undefined) payload.currency = body.currency;
        if (body.notes !== undefined) payload.notes = body.notes;
        const { data, error } = await supabase.from('account_transactions').update(payload).eq('id', id).eq('user_id', user.id).select('*').single();
        if (error) throw new Error(error.message);
        sendJson(res, 200, mapTransaction(data));
        return;
      }
      if (req.method === 'DELETE') {
        const { error } = await supabase.from('account_transactions').delete().eq('id', id).eq('user_id', user.id);
        if (error) throw new Error(error.message);
        sendJson(res, 204, {});
        return;
      }
    }

    if (path === '/api/imports') {
      if (req.method === 'GET') {
        const { data, error } = await supabase.from('csv_import_history').select('*').eq('user_id', user.id).order('imported_at', { ascending: false });
        if (error) throw new Error(error.message);
        sendJson(res, 200, (data || []).map((row) => ({
          id: row.id,
          userId: row.user_id,
          accountId: row.account_id,
          fileName: row.file_name,
          sourceTimezone: row.source_timezone,
          importedAt: row.imported_at,
          totalRows: Number(row.total_rows),
          importedCount: Number(row.imported_count),
          skippedCount: Number(row.skipped_count),
          errorCount: Number(row.error_count),
          columnMapping: row.column_mapping ?? {},
          errorReport: row.error_report ?? [],
        })));
        return;
      }
      if (req.method === 'POST') {
        const body = await readBody(req);
        const { data, error } = await supabase.from('csv_import_history').insert({
          user_id: user.id,
          account_id: body.accountId,
          file_name: body.fileName,
          source_timezone: body.sourceTimezone,
          total_rows: body.totalRows,
          imported_count: body.importedCount,
          skipped_count: body.skippedCount,
          error_count: body.errorCount,
          column_mapping: body.columnMapping,
          error_report: body.errorReport,
        }).select('*').single();
        if (error) throw new Error(error.message);
        sendJson(res, 201, {
          id: data.id,
          userId: data.user_id,
          accountId: data.account_id,
          fileName: data.file_name,
          sourceTimezone: data.source_timezone,
          importedAt: data.imported_at,
          totalRows: Number(data.total_rows),
          importedCount: Number(data.imported_count),
          skippedCount: Number(data.skipped_count),
          errorCount: Number(data.error_count),
          columnMapping: data.column_mapping ?? {},
          errorReport: data.error_report ?? [],
        });
        return;
      }
    }

    sendJson(res, 404, { error: `Route not found: ${req.method} ${path}` });
  } catch (err) {
    const status = err && typeof err === 'object' && 'status' in err ? Number(err.status) : 500;
    sendJson(res, status, { error: err instanceof Error ? err.message : 'Internal Server Error' });
  }
}

export const server = http.createServer(handler);

if (process.argv[1] && process.argv[1].endsWith('server.mjs')) {
  server.listen(PORT, () => {
    console.log(`PTT Trader Backend API listening on http://localhost:${PORT}`);
  });
}
