const { execFileSync, spawnSync } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const assert = require('node:assert/strict');
const path = require('node:path');
const root = path.resolve(__dirname, '../..'), volume = 'grav8workflow-secret-check-' + randomUUID();
const run = args => execFileSync('docker', args, { cwd: root, encoding: 'utf8', timeout: 120000 }).trim();
try {
  run(['volume', 'create', '--label', 'grav8workflow.test=secrets', volume]);
  const args = ['run', '--rm', '--network', 'none', '--read-only', '--user', '0:0', '--mount', `type=volume,source=${volume},target=/bootstrap`,
    '-e', 'Bootstrap__Diretorio=/bootstrap', 'grav8workflow:local', '--init-secrets'];
  assert.match(run(args), /Segredos e certificado privado gerados/);
  const again = spawnSync('docker', args, { cwd: root, encoding: 'utf8', timeout: 120000 });
  assert.equal(again.status, 1); assert.match(again.stderr, /nunca são sobrescritos/);
  const permissions = run(['run', '--rm', '--network', 'none', '--user', '0:0', '--mount', `type=volume,source=${volume},target=/bootstrap,readonly`,
    '--entrypoint', 'stat', 'grav8workflow:local', '-c', '%a %u', '/bootstrap', '/bootstrap/identity.pfx', '/bootstrap/sql_sa_password']);
  assert.deepEqual(permissions.split('\n'), ['700 0', '600 1654', '600 10001']);
  console.log('PASS: preparação em filesystem Linux, PFX gerado, permissões mínimas e proteção contra sobrescrita');
  const env = { ...process.env, GRAV8_HOST: 'localhost:8443', GRAV8_ALLOWED_HOSTS: 'localhost' };
  const sql = "SET NOCOUNT ON; EXECUTE AS LOGIN=N'grav8_app'; SELECT IS_SRVROLEMEMBER(N'sysadmin'),IS_MEMBER(N'db_owner'),HAS_PERMS_BY_NAME(DB_NAME(),N'DATABASE',N'CREATE TABLE'); REVERT; EXECUTE AS LOGIN=N'grav8_migrations'; SELECT IS_SRVROLEMEMBER(N'sysadmin'),IS_MEMBER(N'db_owner'); REVERT;";
  const command = 'export SQLCMDPASSWORD="$(cat /run/secrets/sql_sa_password)"; exec /opt/mssql-tools18/bin/sqlcmd -S localhost -U sa -d Grav8Workflow -C -b -h -1 -W -Q "$1"';
  const roles = execFileSync('docker', ['compose', '-p', 'grav8workflow-check', '-f', 'compose.yaml', '-f', 'compose.local.yaml', 'exec', '-T', 'sql',
    '/bin/bash', '-c', command, 'roles-check', sql], { cwd: root, env, encoding: 'utf8' }).trim().split(/\s+/);
  assert.deepEqual(roles, ['0', '0', '0', '0', '1']);
  console.log('PASS: aplicação sem sysadmin/db_owner/CREATE TABLE e migrations sem sysadmin');
} catch (e) { console.error(e.message); process.exitCode = 1; }
finally {
  // Remove apenas o volume temporário criado acima, após conferir nome e etiqueta.
  const info = JSON.parse(run(['volume', 'inspect', volume]))[0];
  if (info.Name === volume && info.Labels?.['grav8workflow.test'] === 'secrets') run(['volume', 'rm', volume]);
}
