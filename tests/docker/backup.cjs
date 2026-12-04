const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const root = path.resolve(__dirname, '../..');
const env = { ...process.env, GRAV8_HOST: 'localhost:8443', GRAV8_ALLOWED_HOSTS: 'localhost' };
const args = ['compose', '-p', 'grav8workflow-check', '-f', 'compose.yaml', '-f', 'compose.local.yaml'];
const run = more => execFileSync('docker', more, { cwd: root, env, encoding: 'utf8', timeout: 180000 }).trim();
const compose = more => run([...args, ...more]);
let paused = false;
try {
  const key = path.join(root, 'artifacts/docker-backup-check.key');
  const keys = ['--mount', `type=bind,source=${path.dirname(key)},target=/keys`];
  if (!fs.existsSync(key)) run(['run', '--rm', '--network', 'none', '--user', '0:0', '--entrypoint', 'age-keygen', ...keys, 'grav8workflow:local', '-o', '/keys/docker-backup-check.key']);
  env.GRAV8_BACKUP_RECIPIENT = run(['run', '--rm', '--network', 'none', '--user', '0:0', '--entrypoint', 'age-keygen', ...keys, 'grav8workflow:local', '-y', '/keys/docker-backup-check.key']);
  env.BACKUP_NAME = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  compose(['up', '-d', '--wait', 'sql']);
  compose(['stop', 'app']); paused = true;
  compose(['exec', '-T', 'sql', '/bin/bash', '/opt/grav8/sql-backup.sh', env.BACKUP_NAME]);
  compose(['--profile', 'backup', 'run', '--rm', '--no-deps', 'backup']);
  const output = path.join(root, `deploy/backups/${env.BACKUP_NAME}.tar.gz.age`);
  assert.ok(fs.statSync(output).size > 0);
  const listing = run(['run', '--rm', '--network', 'none', '--user', '0:0', '--entrypoint', '/bin/bash', ...keys,
    '--mount', `type=bind,source=${path.join(root, 'deploy/backups')},target=/backups,readonly`, 'grav8workflow:local',
    '-euo', 'pipefail', '-c', `age -d -i /keys/docker-backup-check.key /backups/${env.BACKUP_NAME}.tar.gz.age | tar -tzf -`]);
  assert.ok(listing.includes('bootstrap/identity.pfx') && listing.includes('data/anexos/') && listing.includes('data/identity-keys/') && listing.includes(`sql/backups/${env.BACKUP_NAME}.bak`));
  run(['run', '--rm', '--network', 'none', '--user', '0:0', '--entrypoint', '/bin/bash', ...keys,
    '--mount', `type=bind,source=${path.join(root, 'deploy/backups')},target=/backups,readonly`,
    '--mount', 'type=volume,source=grav8workflow-check_sql_data,target=/restore', 'grav8workflow:local', '-euo', 'pipefail', '-c',
    `umask 077; age -d -i /keys/docker-backup-check.key /backups/${env.BACKUP_NAME}.tar.gz.age | tar -xzOf - sql/backups/${env.BACKUP_NAME}.bak > /restore/backups/${env.BACKUP_NAME}-decrypted.bak; chown 10001:0 /restore/backups/${env.BACKUP_NAME}-decrypted.bak`]);
  const hashes = compose(['exec', '-T', 'sql', 'sha256sum', `/var/opt/mssql/backups/${env.BACKUP_NAME}.bak`, `/var/opt/mssql/backups/${env.BACKUP_NAME}-decrypted.bak`]).split('\n').map(l => l.split(/\s/)[0]);
  assert.equal(hashes[0], hashes[1], 'Backup recuperado do age preserva todos os bytes');
  console.log('PASS: backup SQL/checksum, arquivo age decifrado e inventário de anexos, chaves e segredos preservado');
  const name = 'Grav8WorkflowRestore_' + randomUUID().replaceAll('-', '').slice(0, 8);
  const sql = `BEGIN TRY
    RESTORE DATABASE [${name}] FROM DISK=N'/var/opt/mssql/backups/${env.BACKUP_NAME}-decrypted.bak'
    WITH MOVE N'Grav8Workflow' TO N'/var/opt/mssql/data/${name}.mdf', MOVE N'Grav8Workflow_log' TO N'/var/opt/mssql/data/${name}_log.ldf', CHECKSUM;
    IF (SELECT COUNT(*) FROM [${name}].dbo.Chamados) < 1 THROW 51000, 'Backup sem fixture esperada.', 1;
    PRINT 'RESTORE_CHECK=OK';
    DROP DATABASE [${name}];
    END TRY BEGIN CATCH IF DB_ID(N'${name}') IS NOT NULL DROP DATABASE [${name}]; THROW; END CATCH;`;
  const command = 'export SQLCMDPASSWORD="$(cat /run/secrets/sql_sa_password)"; exec /opt/mssql-tools18/bin/sqlcmd -S localhost -U sa -C -b -t 180 -Q "$1"';
  const restored = compose(['exec', '-T', 'sql', '/bin/bash', '-c', command, 'restore-check', sql]);
  assert.match(restored, /RESTORE_CHECK=OK/);
  compose(['exec', '-T', 'sql', '/bin/rm', '--', `/var/opt/mssql/backups/${env.BACKUP_NAME}.bak`, `/var/opt/mssql/backups/${env.BACKUP_NAME}-decrypted.bak`]);
  console.log('PASS: restauração SQL real em banco temporário isolado, conferência de chamados e remoção só do banco de teste');
} catch (e) { console.error(e.message); process.exitCode = 1; }
finally { if (paused) compose(['start', 'app']); }
