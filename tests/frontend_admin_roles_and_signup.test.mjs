import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { fileURLToPath } from 'node:url';

import {
  ROLES,
  ADMIN_ROLES,
  SIGNUP_ROLES,
  CEO_ONLY_ROLE_KEYS,
  getDashboardPathForRole,
} from '../src/constants/roles.js';
import { DEPARTMENTS } from '../src/constants/departments.js';
import {
  POSITIONS,
  ADMIN_POSITIONS,
  POLICY_ONLY_POSITIONS,
  CEO_ONLY_POSITIONS,
  PUBLIC_SIGNUP_POSITIONS,
} from '../src/constants/positions.js';
import {
  validateAdminRoleCatalog,
  formatAdminRolesError,
} from '../src/lib/adminRoleCatalog.js';

const APPROVED_ROLE_KEYS = [
  'ceo',
  'executive_director',
  'director_manager',
  'supervisor',
  'caseworker',
  'case_aide',
  'finance_staff',
  'hr_staff',
  'it_admin',
  'cultural_worker',
  'clinical_staff',
  'external_worker',
  'resource_director',
  'resource_supervisor',
  'resource_worker',
  'front_desk',
  'board_member',
  'navigator',
  'office_coordinator',
  'executive_officer',
  'cfo_executive',
  'hr_executive',
  'program_director',
  'cultural_director',
  'navigator_supervisor',
  'executive_assistant',
];
const ADMIN_APPROVED_ROLE_KEYS = APPROVED_ROLE_KEYS.filter(
  (k) => !['executive_officer', 'executive_assistant'].includes(k),
);

const UNAPPROVED_EXTRA_ROLE_KEYS = [
  'policy_staff',
  'policy_analyst',
  'policy_manager',
  'policy_governance',
  'data_analyst',
  'mentor',
  'coordinator',
  'admin_assistant',
  'communications',
  'operations_staff',
];

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

function loadBackendRoleCatalog() {
  const raw = execFileSync(
    'python',
    [
      '-c',
      [
        'import json',
        'from app.constants.role import CANONICAL_ROLES, PUBLIC_SIGNUP_ROLE_KEYS',
        'print(json.dumps({',
        '  "roles": list(CANONICAL_ROLES),',
        '  "public_signup_keys": sorted(PUBLIC_SIGNUP_ROLE_KEYS),',
        '}))',
      ].join('\n'),
    ],
    {
      cwd: path.join(REPO_ROOT, 'backend'),
      encoding: 'utf8',
    },
  );
  return JSON.parse(raw.trim());
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      server.close(() => resolve(port));
    });
  });
}

async function waitForHttpReady(url, timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // Server still booting
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

async function connectCdp(debugPort) {
  const deadline = Date.now() + 15000;
  let wsUrl = null;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`http://127.0.0.1:${debugPort}/json/list`);
      const targets = await res.json();
      const page = targets.find((t) => t.type === 'page');
      if (page?.webSocketDebuggerUrl) {
        wsUrl = page.webSocketDebuggerUrl;
        break;
      }
    } catch {
      // Chrome DevTools still starting
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  if (!wsUrl) throw new Error('Unable to connect to Chrome DevTools target');

  const ws = new WebSocket(wsUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', reject, { once: true });
  });

  let nextId = 1;
  const pending = new Map();
  const listeners = new Map();

  ws.addEventListener('message', (event) => {
    const msg = JSON.parse(event.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(msg.error.message));
      else resolve(msg.result);
    } else if (msg.method) {
      const handlers = listeners.get(msg.method) || [];
      for (const h of handlers) h(msg.params);
    }
  });

  const send = (method, params = {}) => {
    const id = nextId++;
    ws.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
    });
  };

  const on = (method, handler) => {
    const arr = listeners.get(method) || [];
    arr.push(handler);
    listeners.set(method, arr);
  };

  const pageErrors = [];
  on('Runtime.exceptionThrown', (p) => {
    pageErrors.push(String(p.exceptionDetails?.exception?.description || p.exceptionDetails?.text || '').slice(0, 300));
  });
  on('Runtime.consoleAPICalled', (p) => {
    if (p.type === 'error') {
      pageErrors.push(
        p.args.map((a) => String(a.value ?? a.description ?? '')).join(' ').slice(0, 300),
      );
    }
  });
  on('Network.loadingFailed', (p) => {
    pageErrors.push(`loadingFailed ${p.errorText} ${p.requestId}`);
  });

  const evaluate = async (expression) => {
    const res = await send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (res.exceptionDetails) {
      throw new Error(
        res.exceptionDetails.exception?.description ||
          res.exceptionDetails.text ||
          'Browser evaluation failed',
      );
    }
    return res.result?.value;
  };

  const waitForCondition = async (expression, timeoutMs = 10000) => {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      const val = await evaluate(expression);
      if (val) return val;
      await new Promise((r) => setTimeout(r, 150));
    }
    let pageState = '';
    try {
      pageState = await evaluate(
        `JSON.stringify({ href: location.href, readyState: document.readyState, rootLen: (document.getElementById('root')?.innerHTML || '').length, body: (document.body?.innerText || '').slice(0, 400), resources: performance.getEntriesByType('resource').length, lastResources: performance.getEntriesByType('resource').slice(-5).map(r => r.name.replace(location.origin, '')) })`,
      );
    } catch {
      // Ignore diagnostics failure
    }
    throw new Error(
      `Timed out waiting for condition: ${expression} | page: ${pageState} | errors: ${JSON.stringify(pageErrors.slice(-8))}`,
    );
  };

  return { ws, send, on, evaluate, waitForCondition };
}

test('frontend role catalog matches backend 26 canonical roles and public signup/admin exclude CEO-only roles', () => {
  const { roles: backendRoles, public_signup_keys: backendPublicKeys } = loadBackendRoleCatalog();
  const backendKeys = backendRoles.map((r) => r.key);
  const frontendKeys = ROLES.map((r) => r.key);
  const adminKeys = ADMIN_ROLES.map((r) => r.key);
  const signupKeys = SIGNUP_ROLES.map((r) => r.key);

  assert.equal(backendKeys.length, 26, 'Backend CANONICAL_ROLES must contain exact 26 canonical roles');
  assert.deepEqual(backendKeys, APPROVED_ROLE_KEYS);
  assert.deepEqual(
    frontendKeys,
    backendKeys,
    'src/constants/roles.js ROLES must match backend CANONICAL_ROLES 1:1',
  );
  assert.deepEqual(adminKeys, ADMIN_APPROVED_ROLE_KEYS);
  assert.deepEqual(
    signupKeys,
    adminKeys,
    'SIGNUP_ROLES must expose all 24 non-CEO-only canonical roles as requests subject to admin approval',
  );
  assert.deepEqual(
    [...backendPublicKeys].sort(),
    [...ADMIN_APPROVED_ROLE_KEYS].sort(),
    'Backend PUBLIC_SIGNUP_ROLE_KEYS must match the exact 24 non-CEO-only roles',
  );

  for (const extraKey of UNAPPROVED_EXTRA_ROLE_KEYS) {
    assert.ok(!frontendKeys.includes(extraKey), `ROLES must exclude unapproved role ${extraKey}`);
    assert.ok(!backendKeys.includes(extraKey), `Backend roles must exclude unapproved role ${extraKey}`);
    assert.ok(!signupKeys.includes(extraKey), `SIGNUP_ROLES must exclude unapproved role ${extraKey}`);
  }

  assert.ok(DEPARTMENTS.includes('Policy & Data'), 'DEPARTMENTS must include Policy & Data');
  assert.ok(DEPARTMENTS.includes('Nursing'), 'DEPARTMENTS must include Nursing');
  assert.ok(DEPARTMENTS.includes('Therapy'), 'DEPARTMENTS must include Therapy');
  assert.equal(getDashboardPathForRole('caseworker'), '/ (Staff Dashboard)');

  const backendPositionRaw = execFileSync(
    'python',
    [
      '-c',
      [
        'import json',
        'from app.constants.position import CANONICAL_POSITIONS, POLICY_ONLY_POSITIONS, PUBLIC_SIGNUP_POSITIONS',
        'print(json.dumps({',
        '  "positions": list(CANONICAL_POSITIONS),',
        '  "policy_only": sorted(POLICY_ONLY_POSITIONS),',
        '  "public_positions": list(PUBLIC_SIGNUP_POSITIONS),',
        '}))',
      ].join('\n'),
    ],
    {
      cwd: path.join(REPO_ROOT, 'backend'),
      encoding: 'utf8',
    },
  );
  const backendPositions = JSON.parse(backendPositionRaw.trim());
  assert.equal(POSITIONS.length, 50, 'Frontend POSITIONS catalog must include all 50 reconciled positions');
  assert.deepEqual(POSITIONS, backendPositions.positions, 'POSITIONS must match backend CANONICAL_POSITIONS 1:1');
  assert.deepEqual([...POLICY_ONLY_POSITIONS].sort(), backendPositions.policy_only);
  assert.deepEqual(CEO_ONLY_POSITIONS, ['Associate Executive Officer', 'Executive Assistant']);
  assert.equal(ADMIN_POSITIONS.length, 48);
  assert.deepEqual(PUBLIC_SIGNUP_POSITIONS, backendPositions.public_positions);
  assert.equal(PUBLIC_SIGNUP_POSITIONS.length, 46);
  assert.ok(!PUBLIC_SIGNUP_POSITIONS.includes('Director of Policy'));
  assert.ok(!PUBLIC_SIGNUP_POSITIONS.includes('Policy Analyst'));
  assert.ok(!PUBLIC_SIGNUP_POSITIONS.includes('Associate Executive Officer'));
  assert.ok(!PUBLIC_SIGNUP_POSITIONS.includes('Executive Assistant'));
});

test('validateAdminRoleCatalog and formatAdminRolesError fail safely on auth, server, network, incomplete, and malformed data', () => {
  const validCatalog = ADMIN_ROLES.map((r) => ({
    key: r.key,
    name: r.label,
    label: r.label,
    description: '',
    department_restrictions: null,
  }));
  const normalized = validateAdminRoleCatalog(validCatalog);
  assert.equal(normalized.length, 24);
  assert.deepEqual(normalized.map((r) => r.key), ADMIN_APPROVED_ROLE_KEYS);

  assert.throws(() => validateAdminRoleCatalog(null), /malformed response/i);
  assert.throws(() => validateAdminRoleCatalog({ items: validCatalog }), /malformed response/i);
  assert.throws(() => validateAdminRoleCatalog([]), /empty role list/i);
  assert.throws(() => validateAdminRoleCatalog([{ key: 'caseworker' }]), /missing a valid key or label/i);
  assert.throws(
    () => validateAdminRoleCatalog([validCatalog[0], validCatalog[0], ...validCatalog.slice(2)]),
    /duplicate role key/i,
  );
  assert.throws(
    () =>
      validateAdminRoleCatalog([
        ...validCatalog.slice(0, 23),
        { key: 'policy_staff', label: 'Policy Staff' },
      ]),
    /unexpected role key/i,
  );
  assert.throws(
    () => validateAdminRoleCatalog(validCatalog.slice(0, 2)),
    /incomplete catalog/i,
  );

  const auth401 = formatAdminRolesError({ status: 401, message: 'Token expired' });
  assert.equal(auth401.isAuthError, true);
  assert.match(auth401.message, /Token expired/);

  const auth403 = formatAdminRolesError({ status: 403, message: 'Permission denied' });
  assert.equal(auth403.isAuthError, true);
  assert.match(auth403.message, /Permission denied/);

  const srv500 = formatAdminRolesError({ status: 500, message: 'Internal failure' });
  assert.equal(srv500.isAuthError, false);
  assert.match(srv500.message, /Server error \(500\)/i);

  const netErr = formatAdminRolesError(new TypeError('Failed to fetch'));
  assert.equal(netErr.isAuthError, false);
  assert.match(netErr.message, /Network error/i);

  const jsonErr = formatAdminRolesError(new SyntaxError('Unexpected token <'));
  assert.equal(jsonErr.isAuthError, false);
  assert.match(jsonErr.message, /invalid JSON/i);
});

test('rendered Admin portal, Pending Approvals, ProtectedRoute guards, and Register page enforce request-only signup boundaries', async (t) => {
  if (!fs.existsSync(CHROME_PATH)) {
    t.skip(`Chrome not found at ${CHROME_PATH}`);
    return;
  }

  const { roles: backendRoles } = loadBackendRoleCatalog();
  const apiRoleCatalog = backendRoles.map((r) => ({
    key: r.key,
    name: r.name,
    label: r.label,
    description: r.description,
    department_restrictions: [],
  }));

  const vitePort = await getFreePort();
  const cdpPort = await getFreePort();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'crbcl-role-ui-test-'));
  const baseUrl = `http://127.0.0.1:${vitePort}`;

  const viteBin = path.join(REPO_ROOT, 'node_modules', 'vite', 'bin', 'vite.js');
  // Build a production bundle into a temp dir (never the repo's dist/) and serve it with
  // `vite preview`: the unbundled dev server loads hundreds of modules too slowly for CI-style runs.
  const buildOutDir = fs.mkdtempSync(path.join(os.tmpdir(), 'crbcl-role-ui-dist-'));
  const viteEnv = {
    ...process.env,
    VITE_API_BASE_URL: baseUrl,
    VITE_ENABLE_DEMO_DATA: 'false',
  };
  execFileSync(process.execPath, [viteBin, 'build', '--outDir', buildOutDir, '--emptyOutDir'], {
    cwd: REPO_ROOT,
    stdio: 'ignore',
    windowsHide: true,
    env: viteEnv,
  });
  const viteProc = spawn(
    process.execPath,
    [viteBin, 'preview', '--outDir', buildOutDir, '--host', '127.0.0.1', '--port', String(vitePort), '--strictPort'],
    {
      cwd: REPO_ROOT,
      stdio: 'ignore',
      windowsHide: true,
      env: viteEnv,
    },
  );

  let chromeProc = null;
  let cdp = null;

  try {
    await waitForHttpReady(baseUrl, 25000);

    chromeProc = spawn(
      CHROME_PATH,
      [
        '--headless=new',
        `--remote-debugging-port=${cdpPort}`,
        `--user-data-dir=${userDataDir}`,
        '--no-first-run',
        '--no-default-browser-check',
        '--disable-gpu',
        'about:blank',
      ],
      {
        stdio: 'ignore',
        windowsHide: true,
      },
    );

    cdp = await connectCdp(cdpPort);
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Fetch.enable', {
      // Only intercept backend API calls; Vite module URLs such as /src/api/*.js must load normally.
      patterns: [{ urlPattern: `${baseUrl}/api/v1/*`, requestStage: 'Request' }],
    });

    const capturedCreatePayloads = [];
    const capturedInvitePayloads = [];
    const capturedAcceptPayloads = [];
    const capturedApproveRequests = [];
    let rolesEndpointMode = 'ok';
    const pendingApplicantFixture = {
      id: '00000000-0000-4000-8000-000000000055',
      email: 'pending.reqadmin@example.invalid',
      full_name: 'Pending Applicant',
      department: 'Resource Team',
      requested_role: 'it_admin',
      roles: [],
      team_access: [],
      is_active: true,
      is_verified: false,
      created_at: '2026-01-01T00:00:00Z',
    };
    const activeWorkerFixture = {
      id: '00000000-0000-4000-8000-000000000056',
      email: 'fixture.worker@example.invalid',
      full_name: 'Fixture Active Worker',
      department: 'Resource Team',
      roles: ['caseworker'],
      team_access: [],
      is_active: true,
      is_verified: true,
      created_at: '2026-01-01T00:00:00Z',
    };
    const dashboardWorkspaceFixture = [
      {
        key: 'front_desk',
        name: 'Front Desk Workspace',
        route: '/front-desk',
        category: 'Intake & Reception',
        description: 'Intake triage workspace',
        security_classification: 'standard',
        is_enabled: true,
        is_system_critical: false,
        has_protected_data: false,
        primary_permission_key: 'front_desk.access',
        authorized_roles: ['front_desk'],
      },
    ];
    let mockAuthMeUser = {
      id: '00000000-0000-4000-8000-000000000001',
      email: 'fixture-it-admin@example.invalid',
      full_name: 'Fixture IT Admin',
      role: 'it_admin',
      roles: ['it_admin'],
      permissions: ['admin.users.manage', 'admin.roles.manage', 'audit.logs.read'],
      is_active: true,
      is_verified: true,
    };

    cdp.on('Fetch.requestPaused', async (params) => {
      const { requestId, request } = params;
      try {
        const url = new URL(request.url);
        let status = 200;
        let bodyObj = {};

        if (request.method === 'OPTIONS') {
          await cdp.send('Fetch.fulfillRequest', {
            requestId,
            responseCode: 204,
            responseHeaders: [
              { name: 'Access-Control-Allow-Origin', value: '*' },
              { name: 'Access-Control-Allow-Methods', value: 'GET, POST, PATCH, PUT, DELETE, OPTIONS' },
              { name: 'Access-Control-Allow-Headers', value: 'Authorization, Content-Type' },
            ],
            body: '',
          });
          return;
        }

        if (url.pathname === '/api/v1/auth/me') {
          bodyObj = mockAuthMeUser;
        } else if (url.pathname === '/api/v1/users/roles') {
          if (rolesEndpointMode === 'network') {
            await cdp.send('Fetch.failRequest', { requestId, errorReason: 'Failed' });
            return;
          } else if (rolesEndpointMode === '401') {
            status = 401;
            bodyObj = { error: { code: 'AUTH_REQUIRED', message: 'Authentication required' } };
          } else if (rolesEndpointMode === '403') {
            status = 403;
            bodyObj = { error: { code: 'PERMISSION_DENIED', message: 'Permission denied: admin.roles.manage required' } };
          } else if (rolesEndpointMode === '500') {
            status = 500;
            bodyObj = { error: { code: 'INTERNAL_ERROR', message: 'Catalog database failure' } };
          } else if (rolesEndpointMode === 'malformed') {
            status = 200;
            bodyObj = { unexpected: true };
          } else if (rolesEndpointMode === 'incomplete') {
            status = 200;
            bodyObj = apiRoleCatalog.slice(0, 2);
          } else if (rolesEndpointMode === 'unapproved') {
            status = 200;
            bodyObj = [
              ...apiRoleCatalog.slice(0, 18),
              { key: 'policy_staff', name: 'Policy Staff', label: 'Policy Staff', description: '' },
            ];
          } else {
            bodyObj = apiRoleCatalog.filter((r) => !CEO_ONLY_ROLE_KEYS.includes(r.key));
          }
        } else if (url.pathname === '/api/v1/users' && request.method === 'GET') {
          bodyObj = { items: [pendingApplicantFixture, activeWorkerFixture], total: 2 };
        } else if (url.pathname.startsWith('/api/v1/users/') && url.pathname.endsWith('/approve') && request.method === 'PATCH') {
          const assignedRole = url.searchParams.get('role_key');
          capturedApproveRequests.push({ pathname: url.pathname, role_key: assignedRole });
          bodyObj = {
            ...pendingApplicantFixture,
            is_verified: true,
            roles: assignedRole ? [assignedRole] : [],
          };
        } else if (url.pathname === '/api/v1/users/invitations' && request.method === 'POST') {
          const parsed = request.postData ? JSON.parse(request.postData) : {};
          capturedInvitePayloads.push(parsed);
          status = 201;
          bodyObj = {
            invitation_id: '00000000-0000-4000-8000-000000000199',
            user: {
              id: '00000000-0000-4000-8000-000000000198',
              email: parsed.email,
              full_name: parsed.full_name,
              department: parsed.department,
              position: parsed.position || null,
              roles: parsed.role_keys || [],
              team_access: parsed.team_access || [],
              is_active: false,
              is_verified: false,
              invitation_pending: true,
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            },
            expires_at: new Date(Date.now() + 48 * 3600 * 1000).toISOString(),
            email_sent: true,
            role_pending: !parsed.role_keys || parsed.role_keys.length === 0,
            message: 'Single-use onboarding invitation sent.',
          };
        } else if (url.pathname === '/api/v1/auth/invitations/validate' && request.method === 'GET') {
          const tok = url.searchParams.get('token');
          if (tok === 'valid-synthetic-invite-token-123456') {
            bodyObj = {
              valid: true,
              status: 'valid',
              masked_email: 'p***@crbcl.ca',
              position: 'Pathways Youth Mentor',
              department: 'Post-Majority (Young Adults)',
              requires_role_approval: true,
              expires_at: new Date(Date.now() + 48 * 3600 * 1000).toISOString(),
            };
          } else {
            status = 400;
            bodyObj = { error: { code: 'INVITATION_INVALID_OR_EXPIRED', message: 'This invitation link is invalid, already used, or expired.' } };
          }
        } else if (url.pathname === '/api/v1/auth/invitations/accept' && request.method === 'POST') {
          const parsed = request.postData ? JSON.parse(request.postData) : {};
          capturedAcceptPayloads.push(parsed);
          bodyObj = {
            success: true,
            message: 'Account credentials saved. Your security role is still pending administrator assignment.',
            email: 'pathways.mentor@crbcl.ca',
            position: 'Pathways Youth Mentor',
            department: 'Post-Majority (Young Adults)',
            has_pin: true,
            requires_role_approval: true,
            roles: [],
          };
        } else if (url.pathname === '/api/v1/users' && request.method === 'POST') {
          const parsed = request.postData ? JSON.parse(request.postData) : {};
          capturedCreatePayloads.push(parsed);
          status = 201;
          bodyObj = {
            id: '00000000-0000-4000-8000-000000000099',
            email: parsed.email,
            full_name: parsed.full_name,
            department: parsed.department,
            roles: parsed.role_keys || [],
            team_access: parsed.team_access || [],
            is_active: true,
            is_verified: true,
            created_at: new Date().toISOString(),
          };
        } else if (url.pathname === '/api/v1/teams') {
          bodyObj = [];
        } else if (url.pathname === '/api/v1/notifications/unread-count') {
          bodyObj = { count: 0, unread_count: 0 };
        } else if (url.pathname.startsWith('/api/v1/audit')) {
          bodyObj = { items: [], total: 0 };
        } else if (url.pathname.startsWith('/api/v1/admin/dashboards')) {
          bodyObj = dashboardWorkspaceFixture;
        }

        const encoded = Buffer.from(JSON.stringify(bodyObj), 'utf8').toString('base64');
        await cdp.send('Fetch.fulfillRequest', {
          requestId,
          responseCode: status,
          responseHeaders: [
            { name: 'Content-Type', value: 'application/json' },
            { name: 'Access-Control-Allow-Origin', value: '*' },
          ],
          body: encoded,
        });
      } catch {
        try {
          await cdp.send('Fetch.failRequest', { requestId, errorReason: 'Failed' });
        } catch {
          // Ignore if connection/target already closed
        }
      }
    });

    // Seed synthetic session token in localStorage before loading /admin
    await cdp.send('Page.navigate', { url: `${baseUrl}/login` });
    // External subresources (e.g. web fonts) can keep readyState below "complete"
    // in a sandboxed run, so wait for the DOM plus the local app origin instead.
    await cdp.waitForCondition(
      `document.readyState !== "loading" && location.origin === ${JSON.stringify(baseUrl)}`,
      35000,
    );
    await cdp.evaluate(`
      localStorage.setItem('crbcl_access_token', JSON.stringify('synthetic-fixture-token'));
      localStorage.setItem('crbcl_current_user', JSON.stringify({
        id: '00000000-0000-4000-8000-000000000001',
        email: 'fixture-it-admin@example.invalid',
        full_name: 'Fixture IT Admin',
        role: 'it_admin',
        roles: ['it_admin'],
        is_active: true,
        is_verified: true,
      }));
      true;
    `);

    await cdp.send('Page.navigate', { url: `${baseUrl}/admin` });
    await cdp.waitForCondition(
      `Array.from(document.querySelectorAll('button')).some(b => /Create Active Account/i.test(b.textContent || ''))`,
      30000,
    );

    const openInviteDialog = async () => {
      await cdp.evaluate(`
        (() => {
          const btn = Array.from(document.querySelectorAll('button')).find(
            b => /Create Active Account/i.test(b.textContent || '') && !b.closest('[role="dialog"]')
          );
          if (!btn) throw new Error('Create Active Account trigger button not found');
          btn.click();
          return true;
        })()
      `);
      await cdp.waitForCondition(
        `Boolean(document.querySelector('[role="dialog"] #create-role'))`,
        10000,
      );
    };

    await openInviteDialog();

    // In Radix UI, Select is a custom combobox button. Click it to open the listbox portal.
    const getRenderedRoleOptions = async () => {
      await cdp.evaluate(`
        (() => {
          const trigger = document.querySelector('#create-role');
          if (!trigger) throw new Error('#create-role trigger not found');
          trigger.click();
          return true;
        })()
      `);
      await cdp.waitForCondition(
        `document.querySelectorAll('[role="option"]').length >= 24`,
        10000,
      );
      const options = await cdp.evaluate(`
        (() => {
          const items = Array.from(document.querySelectorAll('[role="option"]'));
          const res = items.map(el => ({
            label: el.innerText.trim(),
            // Radix doesn't expose value attribute on Item, but text matches canonical labels
          }));
          // Press Escape to close the listbox after inspecting
          document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
          return res;
        })()
      `);
      // Wait for listbox to close
      await cdp.waitForCondition(`document.querySelectorAll('[role="option"]').length === 0`, 5000).catch(() => {});
      return options;
    };

    const selectRadixItem = async (triggerSelector, itemText) => {
      await cdp.evaluate(`
        (() => {
          const trigger = document.querySelector(${JSON.stringify(triggerSelector)});
          if (!trigger) throw new Error('Trigger not found: ' + ${JSON.stringify(triggerSelector)});
          trigger.click();
        })()
      `);
      await cdp.waitForCondition(`document.querySelectorAll('[role="option"]').length > 0`, 10000);
      await cdp.evaluate(`
        (() => {
          const options = Array.from(document.querySelectorAll('[role="option"]'));
          const target = options.find(o => o.innerText.trim() === ${JSON.stringify(itemText)} || o.innerText.includes(${JSON.stringify(itemText)}));
          if (!target) throw new Error('Option not found: ' + ${JSON.stringify(itemText)});
          target.click();
        })()
      `);
      await cdp.waitForCondition(`document.querySelectorAll('[role="option"]').length === 0`, 5000).catch(() => {});
    };

    // Select Policy & Data department using Radix trigger & options
    await selectRadixItem('#create-department', 'Policy & Data');

    // Verify Admin InviteUserDialog exposes all 50 positions including Policy-only titles
    await cdp.evaluate(`document.querySelector('#create-position').click(); true;`);
    await cdp.waitForCondition(`document.querySelectorAll('[role="option"]').length > 10`, 10000);
    const adminPositionTexts = await cdp.evaluate(`
      Array.from(document.querySelectorAll('[role="option"]')).map(o => o.innerText.trim())
    `);
    assert.ok(adminPositionTexts.some(t => t.includes('Director of Policy')), 'Admin provisioning must expose Director of Policy position');
    assert.ok(adminPositionTexts.some(t => t.includes('Policy Analyst')), 'Admin provisioning must expose Policy Analyst position');
    assert.ok(adminPositionTexts.some(t => t.includes('Pathways Youth Mentor')), 'Admin provisioning must expose Pathways Youth Mentor position');
    await cdp.evaluate(`
      (() => {
        const opt = Array.from(document.querySelectorAll('[role="option"]')).find(o => o.innerText.includes('No Position Selected'));
        if (opt) opt.click();
        return true;
      })()
    `);
    await cdp.waitForCondition(`document.querySelectorAll('[role="option"]').length === 0`, 5000).catch(() => {});

    // Inspect rendered role options while Policy & Data is selected
    const renderedRoles = await getRenderedRoleOptions();
    assert.equal(
      renderedRoles.length,
      ADMIN_APPROVED_ROLE_KEYS.length,
      `All ${ADMIN_APPROVED_ROLE_KEYS.length} admin-assignable canonical roles must be available when Policy & Data is selected`,
    );
    const labels = renderedRoles.map(r => r.label);
    assert.ok(labels.some(l => l.includes('Caseworker')), 'Caseworker role must be present in dropdown');
    assert.ok(labels.some(l => l.includes('Supervisor')), 'Supervisor role must be present in dropdown');

    const fillAndSubmitAccountForm = async (email, fullName, roleLabel, departmentVal) => {
      await cdp.evaluate(`
        (() => {
          const dialog = document.querySelector('[role="dialog"]');
          if (!dialog) throw new Error('Dialog not open');
          const setInput = (el, val) => {
            const proto = HTMLInputElement.prototype;
            Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, val);
            el.dispatchEvent(new Event('input', { bubbles: true }));
            el.dispatchEvent(new Event('change', { bubbles: true }));
          };
          const emailInput = dialog.querySelector('input[type="email"]');
          const passInput = dialog.querySelector('input[type="password"]');
          const textInputs = Array.from(dialog.querySelectorAll('input[type="text"], input:not([type])'));
          const nameInput = textInputs.find(el => !el.closest('[data-testid]') && /name/i.test(el.placeholder + el.id + el.name)) || textInputs[0];

          setInput(nameInput, ${JSON.stringify(fullName)});
          setInput(emailInput, ${JSON.stringify(email)});
          if (passInput) setInput(passInput, 'FixturePass!123');
        })()
      `);
      if (departmentVal) {
        await selectRadixItem('#create-department', departmentVal);
      }
      if (roleLabel) {
        await selectRadixItem('#create-role', roleLabel);
      }
      await cdp.evaluate(`
        (() => {
          const dialog = document.querySelector('[role="dialog"]');
          const submitBtn = Array.from(dialog.querySelectorAll('button[type="submit"], button')).find(
            b => /Create Active Account/i.test(b.textContent || '')
          );
          if (!submitBtn) throw new Error('Submit button not found inside dialog');
          submitBtn.click();
          return true;
        })()
      `);
    };

    const dismissSuccessDialog = async () => {
      await cdp.waitForCondition(
        `Array.from(document.querySelectorAll('button')).some(b => /Done & Close/i.test(b.textContent || ''))`,
        10000,
      );
      await cdp.evaluate(`
        (() => {
          const btn = Array.from(document.querySelectorAll('button')).find(
            b => /Done & Close/i.test(b.textContent || '')
          );
          if (btn) btn.click();
          return true;
        })()
      `);
      await cdp.waitForCondition(`!document.querySelector('[role="dialog"]')`, 5000).catch(() => {});
    };

    // Submit with caseworker under Policy & Data
    await fillAndSubmitAccountForm(
      'fixture.caseworker@crbcl.test',
      'Fixture Policy Caseworker',
      'Caseworker',
      'Policy & Data',
    );
    await dismissSuccessDialog();
    // Wait briefly to ensure POST payload was captured
    const deadline1 = Date.now() + 5000;
    while (capturedCreatePayloads.length < 1 && Date.now() < deadline1) {
      await new Promise((r) => setTimeout(r, 100));
    }
    assert.equal(capturedCreatePayloads.length, 1);
    assert.deepEqual(capturedCreatePayloads[0].role_keys, ['caseworker']);
    assert.equal(capturedCreatePayloads[0].department, 'Policy & Data');

    // Submit with supervisor under Policy & Data
    await openInviteDialog();
    await fillAndSubmitAccountForm(
      'fixture.supervisor@crbcl.test',
      'Fixture Policy Supervisor',
      'Supervisor',
      'Policy & Data',
    );
    await dismissSuccessDialog();
    const deadline2 = Date.now() + 5000;
    while (capturedCreatePayloads.length < 2 && Date.now() < deadline2) {
      await new Promise((r) => setTimeout(r, 100));
    }
    assert.equal(capturedCreatePayloads.length, 2);
    assert.deepEqual(capturedCreatePayloads[1].role_keys, ['supervisor']);
    assert.equal(capturedCreatePayloads[1].department, 'Policy & Data');

    // Submit secure email invitation mode with pending role and no password
    await openInviteDialog();
    await cdp.evaluate(`
      (() => {
        const dialog = document.querySelector('[role="dialog"]');
        const modeBtn = Array.from(dialog.querySelectorAll('button')).find(
          b => /Send Email Invitation/i.test(b.textContent || '')
        );
        if (!modeBtn) throw new Error('Send Email Invitation toggle not found');
        modeBtn.click();
        const setInput = (el, val) => {
          const proto = HTMLInputElement.prototype;
          Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, val);
          el.dispatchEvent(new Event('input', { bubbles: true }));
          el.dispatchEvent(new Event('change', { bubbles: true }));
        };
        const emailInput = dialog.querySelector('input[type="email"]');
        const nameInput = dialog.querySelector('#create-name');
        setInput(nameInput, 'Synthetic Youth Mentor');
        setInput(emailInput, 'mentor.invite@example.invalid');
      })()
    `);
    await selectRadixItem('#create-position', 'Pathways Youth Mentor');
    await cdp.evaluate(`
      (() => {
        const dialog = document.querySelector('[role="dialog"]');
        const submitBtn = Array.from(dialog.querySelectorAll('button[type="submit"], button')).find(
          b => /Send Single-Use Invite/i.test(b.textContent || '')
        );
        if (!submitBtn) throw new Error('Send Single-Use Invite button not found');
        submitBtn.click();
        return true;
      })()
    `);
    await cdp.waitForCondition(
      `Boolean(document.body?.innerText?.includes('Onboarding Invitation Sent!'))`,
      10000,
    );
    const inviteSuccessText = await cdp.evaluate(`document.querySelector('[role="dialog"]')?.innerText || ''`);
    assert.match(inviteSuccessText, /Pending Admin Approval/i);
    assert.ok(!inviteSuccessText.includes('Copy Credentials'));
    assert.equal(capturedInvitePayloads.length, 1);
    assert.equal(capturedInvitePayloads[0].position, 'Pathways Youth Mentor');
    assert.deepEqual(capturedInvitePayloads[0].role_keys, []);
    await dismissSuccessDialog();

    // Verify InviteUserDialog fails visibly on server error, disables Create Active Account, and recovers on Retry
    await cdp.waitForCondition(`!document.querySelector('[role="dialog"]')`, 10000);
    rolesEndpointMode = '500';
    await cdp.evaluate(`
      (() => {
        const btn = Array.from(document.querySelectorAll('button')).find(
          b => /Create Active Account/i.test(b.textContent || '') && !b.closest('[role="dialog"]')
        );
        if (!btn) throw new Error('Create Active Account trigger button not found');
        btn.click();
        return true;
      })()
    `);
    await cdp.waitForCondition(
      `Boolean(document.querySelector('[role="dialog"] [data-testid="invite-roles-error"]'))`,
      10000,
    );
    await cdp.evaluate(`
      (() => {
        const dialog = document.querySelector('[role="dialog"]');
        const setInput = (el, val) => {
          const proto = HTMLInputElement.prototype;
          Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, val);
          el.dispatchEvent(new Event('input', { bubbles: true }));
          el.dispatchEvent(new Event('change', { bubbles: true }));
        };
        setInput(dialog.querySelector('input[type="email"]'), 'blocked.invite@crbcl.test');
        setInput(dialog.querySelector('input[type="password"]'), 'FixturePass!123');
      })()
    `);
    const inviteFailState = await cdp.evaluate(`
      (() => {
        const dialog = document.querySelector('[role="dialog"]');
        const errEl = dialog.querySelector('[data-testid="invite-roles-error"]');
        const submitBtn = Array.from(dialog.querySelectorAll('button[type="submit"], button')).find(
          b => /Create Active Account/i.test(b.textContent || '')
        );
        const retryBtn = errEl?.querySelector('button');
        return {
          errorText: errEl?.innerText || '',
          submitDisabled: submitBtn?.disabled ?? null,
          hasRetry: Boolean(retryBtn),
          hasSelect: Boolean(dialog.querySelector('#create-role')),
        };
      })()
    `);
    assert.match(inviteFailState.errorText, /Server error \(500\)/i);
    assert.equal(inviteFailState.submitDisabled, true, 'Submit must stay disabled when role catalog fails');
    assert.equal(inviteFailState.hasRetry, true, 'Retry button must be shown on server error');
    assert.equal(inviteFailState.hasSelect, false, 'Fallback role selector must not appear on server error');

    rolesEndpointMode = 'ok';
    await cdp.evaluate(`
      document.querySelector('[role="dialog"] [data-testid="invite-roles-error"] button').click();
      true;
    `);
    await cdp.waitForCondition(
      `Boolean(document.querySelector('[role="dialog"] #create-role'))`,
      10000,
    );
    const inviteRetrySubmitEnabled = await cdp.evaluate(`
      (() => {
        const dialog = document.querySelector('[role="dialog"]');
        const submitBtn = Array.from(dialog.querySelectorAll('button[type="submit"], button')).find(
          b => /Create Active Account/i.test(b.textContent || '')
        );
        return Boolean(submitBtn && !submitBtn.disabled);
      })()
    `);
    assert.equal(inviteRetrySubmitEnabled, true, 'Retry recovery must re-enable Create Active Account');
    await cdp.evaluate(`
      (() => {
        const dialog = document.querySelector('[role="dialog"]');
        const cancelBtn = Array.from(dialog.querySelectorAll('button')).find(
          b => /^Cancel$/i.test((b.textContent || '').trim())
        );
        cancelBtn?.click();
        return true;
      })()
    `);
    await cdp.waitForCondition(`!document.querySelector('[role="dialog"]')`, 10000);

    // Verify EditUserDialog fails visibly on 500, disables Save Changes, and recovers on Retry
    rolesEndpointMode = '500';
    await cdp.evaluate(`
      (() => {
        const btn = Array.from(document.querySelectorAll('button')).find(
          b => /Edit Role/i.test(b.textContent || '')
        );
        if (!btn) throw new Error('Edit Role button not found');
        btn.click();
        return true;
      })()
    `);
    await cdp.waitForCondition(
      `Boolean(document.querySelector('[role="dialog"] [data-testid="edit-roles-error"]'))`,
      10000,
    );
    const editFailState = await cdp.evaluate(`
      (() => {
        const dialog = document.querySelector('[role="dialog"]');
        const errEl = dialog.querySelector('[data-testid="edit-roles-error"]');
        const saveBtn = Array.from(dialog.querySelectorAll('button')).find(
          b => /Save Changes/i.test(b.textContent || '')
        );
        return {
          errorText: errEl?.innerText || '',
          saveDisabled: saveBtn?.disabled ?? null,
          hasRetry: Boolean(errEl?.querySelector('button')),
        };
      })()
    `);
    assert.match(editFailState.errorText, /Server error \(500\)/i);
    assert.equal(editFailState.saveDisabled, true, 'Save Changes must stay disabled when role catalog fails');
    assert.equal(editFailState.hasRetry, true);

    rolesEndpointMode = 'ok';
    await cdp.evaluate(`
      document.querySelector('[role="dialog"] [data-testid="edit-roles-error"] button').click();
      true;
    `);
    await cdp.waitForCondition(
      `Array.from(document.querySelectorAll('[role="dialog"] button')).some(b => /Save Changes/i.test(b.textContent || '') && !b.disabled)`,
      10000,
    );
    const editRetrySaveEnabled = await cdp.evaluate(`
      (() => {
        const dialog = document.querySelector('[role="dialog"]');
        const saveBtn = Array.from(dialog.querySelectorAll('button')).find(
          b => /Save Changes/i.test(b.textContent || '')
        );
        return Boolean(saveBtn && !saveBtn.disabled);
      })()
    `);
    assert.equal(editRetrySaveEnabled, true, 'Save Changes should re-enable after Retry recovers');
    await cdp.evaluate(`
      (() => {
        const dialog = document.querySelector('[role="dialog"]');
        const cancelBtn = Array.from(dialog.querySelectorAll('button')).find(
          b => /^Cancel$/i.test((b.textContent || '').trim())
        );
        cancelBtn?.click();
        return true;
      })()
    `);
    await cdp.waitForCondition(`!document.querySelector('[role="dialog"]')`, 10000);

    // Verify DashboardControlCentre Manage Role Access modal fails visibly on malformed catalog and recovers on Retry
    await cdp.evaluate(`
      (() => {
        const tabBtn = Array.from(document.querySelectorAll('button')).find(
          b => /Dashboard Control Centre/i.test(b.textContent || '')
        );
        if (!tabBtn) throw new Error('Dashboard Control Centre tab button not found');
        tabBtn.click();
        return true;
      })()
    `);
    await cdp.waitForCondition(
      `Array.from(document.querySelectorAll('button')).some(b => /Manage Roles/i.test(b.textContent || ''))`,
      10000,
    );
    rolesEndpointMode = 'malformed';
    await cdp.evaluate(`
      (() => {
        const btn = Array.from(document.querySelectorAll('button')).find(
          b => /Manage Roles/i.test(b.textContent || '')
        );
        btn.click();
        return true;
      })()
    `);
    await cdp.waitForCondition(
      `Boolean(document.querySelector('[role="dialog"] [data-testid="control-centre-roles-error"]'))`,
      10000,
    );
    const ccFailState = await cdp.evaluate(`
      (() => {
        const dialog = document.querySelector('[role="dialog"]');
        const errEl = dialog.querySelector('[data-testid="control-centre-roles-error"]');
        const saveBtn = Array.from(dialog.querySelectorAll('button')).find(
          b => /Save Role Permissions/i.test(b.textContent || '')
        );
        return {
          errorText: errEl?.innerText || '',
          saveDisabled: saveBtn?.disabled ?? null,
          hasRetry: Boolean(errEl?.querySelector('button')),
        };
      })()
    `);
    assert.match(ccFailState.errorText, /malformed response/i);
    assert.equal(ccFailState.saveDisabled, true, 'Save Role Permissions must stay disabled when catalog is malformed');
    assert.equal(ccFailState.hasRetry, true);

    rolesEndpointMode = 'ok';
    await cdp.evaluate(`
      document.querySelector('[role="dialog"] [data-testid="control-centre-roles-error"] button').click();
      true;
    `);
    await cdp.waitForCondition(
      `document.querySelectorAll('[role="dialog"] label').length >= 24`,
      10000,
    );
    const ccRetryEnabled = await cdp.evaluate(`
      (() => {
        const dialog = document.querySelector('[role="dialog"]');
        const saveBtn = Array.from(dialog.querySelectorAll('button')).find(
          b => /Save Role Permissions/i.test(b.textContent || '')
        );
        return Boolean(saveBtn && !saveBtn.disabled);
      })()
    `);
    assert.equal(ccRetryEnabled, true, 'Save Role Permissions should re-enable after Retry recovers');
    await cdp.evaluate(`
      (() => {
        const dialog = document.querySelector('[role="dialog"]');
        const cancelBtn = Array.from(dialog.querySelectorAll('button')).find(
          b => /^Cancel$/i.test((b.textContent || '').trim())
        );
        cancelBtn?.click();
        return true;
      })()
    `);
    await cdp.waitForCondition(`!document.querySelector('[role="dialog"]')`, 10000);

    // Verify Pending Approvals fails visibly across 500, network failure, malformed data, incomplete catalog, and 403, and recovers on Retry
    rolesEndpointMode = '500';
    await cdp.evaluate(`
      (() => {
        const btn = Array.from(document.querySelectorAll('button')).find(
          b => /Pending Approvals/i.test(b.textContent || '')
        );
        if (!btn) throw new Error('Pending Approvals tab button not found');
        btn.click();
        return true;
      })()
    `);
    await cdp.waitForCondition(
      `Boolean(document.querySelector('[data-testid="pending-roles-error"]'))`,
      10000,
    );
    const assertPendingBlocked = async (expectedRegex, expectRetry = true) => {
      const state = await cdp.evaluate(`
        (() => {
          const errEl = document.querySelector('[data-testid="pending-roles-error"]');
          const sel = document.querySelector('select[aria-label="Assign role for Pending Applicant"]');
          const row = sel?.closest('tr');
          const approveBtn = row
            ? Array.from(row.querySelectorAll('button')).find(b => /Approve Access/i.test(b.textContent || ''))
            : null;
          return {
            errorText: errEl?.innerText || '',
            retryVisible: Boolean(errEl?.querySelector('button')),
            selectDisabled: sel?.disabled ?? null,
            optionValues: sel ? Array.from(sel.options).map(o => o.value).filter(Boolean) : [],
            approveDisabled: approveBtn?.disabled ?? null,
          };
        })()
      `);
      assert.match(state.errorText, expectedRegex);
      assert.equal(state.retryVisible, expectRetry);
      assert.equal(state.selectDisabled, true, 'Pending role dropdown must stay disabled on error');
      assert.deepEqual(state.optionValues, [], 'No fallback roles may populate Pending role dropdown on error');
      assert.equal(state.approveDisabled, true, 'Approve Access must stay disabled on error');
    };

    await assertPendingBlocked(/Server error \(500\)/i, true);

    rolesEndpointMode = 'network';
    await cdp.evaluate(`document.querySelector('[data-testid="pending-roles-error"] button').click(); true;`);
    await cdp.waitForCondition(
      `/Network error/i.test(document.querySelector('[data-testid="pending-roles-error"]')?.innerText || '')`,
      10000,
    );
    await assertPendingBlocked(/Network error/i, true);

    rolesEndpointMode = 'malformed';
    await cdp.evaluate(`document.querySelector('[data-testid="pending-roles-error"] button').click(); true;`);
    await cdp.waitForCondition(
      `/malformed response/i.test(document.querySelector('[data-testid="pending-roles-error"]')?.innerText || '')`,
      10000,
    );
    await assertPendingBlocked(/malformed response/i, true);

    rolesEndpointMode = 'incomplete';
    await cdp.evaluate(`document.querySelector('[data-testid="pending-roles-error"] button').click(); true;`);
    await cdp.waitForCondition(
      `/incomplete catalog/i.test(document.querySelector('[data-testid="pending-roles-error"]')?.innerText || '')`,
      10000,
    );
    await assertPendingBlocked(/incomplete catalog/i, true);

    rolesEndpointMode = 'unapproved';
    await cdp.evaluate(`document.querySelector('[data-testid="pending-roles-error"] button').click(); true;`);
    await cdp.waitForCondition(
      `/unexpected role key/i.test(document.querySelector('[data-testid="pending-roles-error"]')?.innerText || '')`,
      10000,
    );
    await assertPendingBlocked(/unexpected role key/i, true);

    // Retry succeeds -> catalog loads -> explicit role selection required before Approve Access
    rolesEndpointMode = 'ok';
    await cdp.evaluate(`document.querySelector('[data-testid="pending-roles-error"] button').click(); true;`);
    await cdp.waitForCondition(
      `!document.querySelector('[data-testid="pending-roles-error"]') && !document.querySelector('select[aria-label="Assign role for Pending Applicant"]')?.disabled`,
      10000,
    );
    await cdp.waitForCondition(
      `Boolean(document.querySelector('select[aria-label="Assign role for Pending Applicant"]'))`,
      10000,
    );
    const pendingState = await cdp.evaluate(`
      (() => {
        const sel = document.querySelector('select[aria-label="Assign role for Pending Applicant"]');
        const row = sel.closest('tr');
        const approveBtn = Array.from(row.querySelectorAll('button')).find(
          b => /Approve Access/i.test(b.textContent || '')
        );
        return {
          initialValue: sel.value,
          optionValues: Array.from(sel.options).map(o => o.value),
          approveDisabledInitially: approveBtn ? approveBtn.disabled : null,
          rowText: row.innerText,
        };
      })()
    `);
    assert.equal(pendingState.initialValue, '', 'Pending role selector must default to empty explicit prompt');
    assert.equal(pendingState.approveDisabledInitially, true, 'Approve Access must stay disabled until a role is selected');
    assert.ok(pendingState.rowText.includes('IT ADMIN'), 'Pending row should display applicant requested_role');
    assert.deepEqual(
      pendingState.optionValues.filter(Boolean),
      ADMIN_APPROVED_ROLE_KEYS,
      'Pending role selector must offer the exact 24 non-CEO-only canonical roles from /users/roles',
    );

    await cdp.evaluate(`
      (() => {
        const sel = document.querySelector('select[aria-label="Assign role for Pending Applicant"]');
        const row = sel.closest('tr');
        const proto = HTMLSelectElement.prototype;
        Object.getOwnPropertyDescriptor(proto, 'value').set.call(sel, 'supervisor');
        sel.dispatchEvent(new Event('change', { bubbles: true }));
      })()
    `);
    await cdp.waitForCondition(`
      (() => {
        const sel = document.querySelector('select[aria-label="Assign role for Pending Applicant"]');
        const row = sel.closest('tr');
        const approveBtn = Array.from(row.querySelectorAll('button')).find(
          b => /Approve Access/i.test(b.textContent || '')
        );
        return Boolean(approveBtn && !approveBtn.disabled);
      })()
    `, 5000);
    await cdp.evaluate(`
      (() => {
        const sel = document.querySelector('select[aria-label="Assign role for Pending Applicant"]');
        const row = sel.closest('tr');
        const approveBtn = Array.from(row.querySelectorAll('button')).find(
          b => /Approve Access/i.test(b.textContent || '')
        );
        approveBtn.click();
        return true;
      })()
    `);
    const deadlineApprove = Date.now() + 5000;
    while (capturedApproveRequests.length < 1 && Date.now() < deadlineApprove) {
      await new Promise((r) => setTimeout(r, 100));
    }
    assert.equal(capturedApproveRequests.length, 1);
    assert.equal(capturedApproveRequests[0].role_key, 'supervisor');

    // Verify 403/401 on /users/roles displays authorization error without Retry and keeps Pending actions disabled
    rolesEndpointMode = '403';
    await cdp.evaluate(`
      (() => {
        const allTab = Array.from(document.querySelectorAll('button')).find(
          b => /All Staff Accounts/i.test(b.textContent || '')
        );
        allTab?.click();
        return true;
      })()
    `);
    await cdp.waitForCondition(
      `Boolean(document.querySelector('input[placeholder*="Search staff"]'))`,
      10000,
    );
    await cdp.evaluate(`
      (() => {
        const pendingTab = Array.from(document.querySelectorAll('button')).find(
          b => /Pending Approvals/i.test(b.textContent || '')
        );
        pendingTab?.click();
        return true;
      })()
    `);
    await cdp.waitForCondition(
      `Boolean(document.querySelector('[data-testid="pending-roles-error"]'))`,
      10000,
    );
    await assertPendingBlocked(/admin\.roles\.manage|not authorized|Permission denied/i, false);

    // Clear session and verify public /register page still offers all 19 approved request roles even while admin endpoint returns 500
    rolesEndpointMode = '500';
    await cdp.evaluate(`localStorage.clear(); true;`);
    await cdp.send('Page.navigate', { url: `${baseUrl}/register` });
    await cdp.waitForCondition(`Boolean(document.querySelector('#requestedRole'))`, 10000);

    const registerRoleValues = await cdp.evaluate(`
      Array.from(document.querySelector('#requestedRole').options).map(o => o.value)
    `);
    assert.equal(registerRoleValues.length, 24, 'Public /register must offer exact 24 non-CEO-only canonical roles as requests');
    assert.deepEqual(registerRoleValues, ADMIN_APPROVED_ROLE_KEYS);
    assert.ok(!registerRoleValues.includes('executive_officer'), 'Public /register must exclude executive_officer');
    assert.ok(!registerRoleValues.includes('executive_assistant'), 'Public /register must exclude executive_assistant');
    for (const extraKey of UNAPPROVED_EXTRA_ROLE_KEYS) {
      assert.ok(!registerRoleValues.includes(extraKey), `Public /register must exclude unapproved role ${extraKey}`);
    }
    const registerText = await cdp.evaluate(`document.body?.innerText || ''`);
    assert.ok(registerText.includes('Subject to Admin approval'));
    assert.ok(registerText.includes('does not grant system roles, permissions, or dashboard access'));

    const registerDeptValues = await cdp.evaluate(`
      Array.from(document.querySelector('#department').options).map(o => o.value)
    `);
    assert.ok(
      !registerDeptValues.includes('Policy & Data') && !registerDeptValues.includes('Policy'),
      'Public /register must not expose Policy & Data or Policy department options',
    );
    assert.ok(
      registerDeptValues.includes('Nursing'),
      'Public /register must expose Nursing department option',
    );
    assert.ok(
      registerDeptValues.includes('Therapy'),
      'Public /register must expose Therapy department option',
    );

    const registerPositionValues = await cdp.evaluate(`
      Array.from(document.querySelector('#position').options).map(o => o.value).filter(Boolean)
    `);
    assert.equal(registerPositionValues.length, 46, 'Public /register must expose exact 46 non-Policy non-CEO-only positions');
    assert.ok(!registerPositionValues.includes('Director of Policy'), 'Public /register must exclude Director of Policy');
    assert.ok(!registerPositionValues.includes('Policy Analyst'), 'Public /register must exclude Policy Analyst');
    assert.ok(!registerPositionValues.includes('Associate Executive Officer'), 'Public /register must exclude Associate Executive Officer');
    assert.ok(!registerPositionValues.includes('Executive Assistant'), 'Public /register must exclude Executive Assistant');
    assert.ok(registerPositionValues.includes('Pathways Youth Mentor'));
    assert.ok(registerPositionValues.includes('Young Adulthood Case Worker'));

    // Verify /accept-invite missing token renders error cleanly, and valid token lets staff set password + PIN
    await cdp.send('Page.navigate', { url: `${baseUrl}/accept-invite` });
    await cdp.waitForCondition(
      `Boolean(document.body?.innerText?.includes('Invitation unavailable'))`,
      10000,
    );

    await cdp.send('Page.navigate', { url: `${baseUrl}/accept-invite?token=valid-synthetic-invite-token-123456` });
    await cdp.waitForCondition(
      `Boolean(document.querySelector('#invite-password') && document.querySelector('#invite-pin'))`,
      10000,
    );
    const acceptPageText = await cdp.evaluate(`document.body?.innerText || ''`);
    assert.ok(acceptPageText.includes('Pathways Youth Mentor'));
    assert.ok(acceptPageText.includes('security role assignment is still pending administrator review'));
    await cdp.evaluate(`
      (() => {
        const setInput = (selector, val) => {
          const el = document.querySelector(selector);
          const proto = HTMLInputElement.prototype;
          Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, val);
          el.dispatchEvent(new Event('input', { bubbles: true }));
          el.dispatchEvent(new Event('change', { bubbles: true }));
        };
        setInput('#invite-password', 'StrongStaff!2026');
        setInput('#invite-confirm-password', 'StrongStaff!2026');
        setInput('#invite-pin', '482913');
        setInput('#invite-confirm-pin', '482913');
        document.querySelector('form button[type="submit"]').click();
        return true;
      })()
    `);
    await cdp.waitForCondition(
      `Boolean(document.body?.innerText?.includes('Account setup complete'))`,
      10000,
    );
    const acceptDoneText = await cdp.evaluate(`document.body?.innerText || ''`);
    assert.ok(acceptDoneText.includes('Pending Role Review'));
    assert.equal(capturedAcceptPayloads.length, 1);
    assert.equal(capturedAcceptPayloads[0].token, 'valid-synthetic-invite-token-123456');
    assert.equal(capturedAcceptPayloads[0].password, 'StrongStaff!2026');
    assert.equal(capturedAcceptPayloads[0].pin, '482913');

    // Pending registrant (even with 'admin' in email and requested_role 'it_admin') is blocked from /admin and protected dashboards
    mockAuthMeUser = {
      id: '00000000-0000-4000-8000-000000000055',
      email: 'signup.reqadmin@example.invalid',
      full_name: 'Pending Admin Requester',
      roles: [],
      permissions: [],
      team_access: [],
      is_active: true,
      is_verified: false,
      requested_role: 'it_admin',
    };
    await cdp.evaluate(`
      localStorage.setItem('crbcl_access_token', JSON.stringify('synthetic-pending-token'));
      localStorage.setItem('crbcl_current_user', JSON.stringify(${JSON.stringify(mockAuthMeUser)}));
      true;
    `);
    await cdp.send('Page.navigate', { url: `${baseUrl}/admin` });
    await cdp.waitForCondition(`location.pathname.startsWith('/admin/login')`, 10000);

    await cdp.send('Page.navigate', { url: `${baseUrl}/` });
    await cdp.waitForCondition(
      `Boolean(document.body?.innerText?.includes('Pending Administrator Approval'))`,
      10000,
    );
    const pendingGateText = await cdp.evaluate(`document.body?.innerText || ''`);
    assert.ok(pendingGateText.includes('Requested Role: It Admin'));
    assert.ok(pendingGateText.includes('does not grant permissions until approved'));

    await cdp.send('Page.navigate', { url: `${baseUrl}/nursing` });
    await cdp.waitForCondition(
      `Boolean(document.body?.innerText?.includes('Pending Administrator Approval'))`,
      10000,
    );
    const pendingNursingText = await cdp.evaluate(`document.body?.innerText || ''`);
    assert.ok(!pendingNursingText.includes('Nursing Department Dashboard'));

    // Even after email OTP verification sets is_verified=true, an unapproved user with roles=[] remains blocked
    mockAuthMeUser = {
      ...mockAuthMeUser,
      is_verified: true,
      roles: [],
      requested_role: 'ceo',
    };
    await cdp.evaluate(`
      localStorage.setItem('crbcl_current_user', JSON.stringify(${JSON.stringify(mockAuthMeUser)}));
      true;
    `);
    await cdp.send('Page.navigate', { url: `${baseUrl}/` });
    await cdp.waitForCondition(
      `Boolean(document.body?.innerText?.includes('Pending Administrator Approval'))`,
      10000,
    );
    const postOtpPendingText = await cdp.evaluate(`document.body?.innerText || ''`);
    assert.ok(postOtpPendingText.includes('Requested Role: Ceo'));

    // Re-authenticate as verified clinical_staff before navigating to authenticated dashboard routes
    mockAuthMeUser = {
      id: '00000000-0000-4000-8000-000000000001',
      email: 'fixture-nurse@example.invalid',
      full_name: 'Fixture Nurse',
      role: 'clinical_staff',
      roles: ['clinical_staff'],
      is_active: true,
      is_verified: true,
    };
    await cdp.evaluate(`
      localStorage.setItem('crbcl_access_token', JSON.stringify('synthetic-fixture-token'));
      localStorage.setItem('crbcl_current_user', JSON.stringify(${JSON.stringify(mockAuthMeUser)}));
      true;
    `);

    // Verify /nursing and /therapy routes render generic preliminary shells
    await cdp.send('Page.navigate', { url: `${baseUrl}/nursing` });
    await cdp.waitForCondition(`Boolean(document.body?.innerText?.includes('Nursing Department Dashboard'))`, 15000);
    const nursingText = await cdp.evaluate(`document.body?.innerText || ''`);
    assert.ok(nursingText.includes('Preliminary Department Shell'));
    assert.ok(nursingText.includes('Requirements Pending Confirmation'));
    assert.ok(!nursingText.includes('company-policy'));

    await cdp.send('Page.navigate', { url: `${baseUrl}/therapy` });
    await cdp.waitForCondition(`Boolean(document.body?.innerText?.includes('Therapy Department Dashboard'))`, 15000);
    const therapyText = await cdp.evaluate(`document.body.innerText`);
    assert.ok(therapyText.includes('Preliminary Department Shell'));
    assert.ok(therapyText.includes('Requirements Pending Confirmation'));
    assert.ok(!therapyText.includes('company-policy'));
  } finally {
    if (cdp?.ws) {
      try {
        cdp.ws.close();
      } catch {
        // Ignore
      }
    }
    if (chromeProc && !chromeProc.killed) {
      try {
        chromeProc.kill();
      } catch {
        // Ignore
      }
    }
    if (viteProc && !viteProc.killed) {
      try {
        viteProc.kill();
      } catch {
        // Ignore
      }
    }
    try {
      execFileSync('taskkill', ['/PID', String(viteProc.pid), '/T', '/F'], { stdio: 'ignore' });
    } catch {
      // Already exited
    }
    if (chromeProc?.pid) {
      try {
        execFileSync('taskkill', ['/PID', String(chromeProc.pid), '/T', '/F'], { stdio: 'ignore' });
      } catch {
        // Already exited
      }
    }
    try {
      fs.rmSync(userDataDir, { recursive: true, force: true });
    } catch {
      // Windows file locks may linger briefly after kill
    }
    try {
      fs.rmSync(buildOutDir, { recursive: true, force: true });
    } catch {
      // Ignore temp cleanup failure
    }
  }
});
