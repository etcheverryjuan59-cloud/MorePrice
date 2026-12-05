#!/bin/bash
set -eu
umask 077
root=/workspace/.moreprice-test
install -d -m 700 "$root"
cd /workspace/MorePrice
export npm_config_cache=/tmp/moreprice-npm
npm ci --prefix backend --no-audit --no-fund
npm ci --no-audit --no-fund
cd "$root"
cat > 'migrate.cjs' <<'MP_FILE_END'
const {Client}=require('/workspace/MorePrice/node_modules/pg');
const fs=require('node:fs');
const dir='/workspace/MorePrice/';
const read=p=>fs.readFileSync(p,'utf8');
const connect=async database=>{
 const c=new Client({host:'127.0.0.1',port:55439,user:'postgres',password:read('admin.pass').trim(),database});
 await c.connect();return c;
};
(async()=>{
 const admin=await connect('postgres');
 await admin.query('CREATE DATABASE more_price_test');await admin.end();
 const db=await connect('more_price_test');
 const files=['more_price_schema_v0.1.sql',...fs.readdirSync(dir+'database').filter(s=>s.startsWith('more_price_migration')).sort()];
 for(const file of files){await db.query(read(dir+'database/'+file).replace(/^\\set ON_ERROR_STOP on\s*$/m,''));console.log(file);}
 const password=read('web.pass').trim();
 if(!/^[a-f0-9]{64}$/.test(password))throw Error('Formato de clave local');
 await db.query(read(dir+'backend/local-web-grants.sql').replace(/^\\getenv[^\n]*\n/m,'').replace(":'web_password'","'"+password+"'"));
 await db.query(read(dir+'backend/local-web-grants-v06.sql'));await db.end();
})().catch(e=>{console.error(e.message);process.exit(1)});

MP_FILE_END
cat > 'start.sh' <<'MP_FILE_END'
#!/bin/bash
set -eu
cd /workspace/.moreprice-test
ctl=node_modules/@embedded-postgres/linux-x64/native/bin/pg_ctl
"$ctl" -D data status >/dev/null || "$ctl" -D data -l pg.log -o "-h 127.0.0.1 -p 55439 -k /workspace/.moreprice-test" -w start
export MORE_PRICE_PGUSER=mp_demo_web MORE_PRICE_PGPORT=55439
MORE_PRICE_TEST_PASSWORD=$(cat web.pass)
export MORE_PRICE_TEST_PASSWORD
cd /workspace/MorePrice
exec npm start

MP_FILE_END
cat > 'package.json' <<'MP_FILE_END'
{
  "dependencies": {
    "@embedded-postgres/linux-x64": "18.7.0-beta.19"
  }
}

MP_FILE_END
cat > 'package-lock.json' <<'MP_FILE_END'
{
  "name": ".moreprice-test",
  "lockfileVersion": 3,
  "requires": true,
  "packages": {
    "": {
      "dependencies": {
        "@embedded-postgres/linux-x64": "18.7.0-beta.19"
      }
    },
    "node_modules/@embedded-postgres/linux-x64": {
      "version": "18.7.0-beta.19",
      "resolved": "https://registry.npmjs.org/@embedded-postgres/linux-x64/-/linux-x64-18.7.0-beta.19.tgz",
      "integrity": "sha512-AtioykrKVZ5N+LNJWnxt1GW3p7yol7/s5nfcvnIpYR6jlCk+c3hHyHgc2c4tK5yeXC/+0uS1Wt53giu22C2yOA==",
      "cpu": [
        "x64"
      ],
      "hasInstallScript": true,
      "license": "MIT",
      "os": [
        "linux"
      ],
      "engines": {
        "node": ">=16"
      }
    }
  }
}

MP_FILE_END
npm ci --no-audit --no-fund
node node_modules/@embedded-postgres/linux-x64/scripts/hydrate-symlinks.js
bin=node_modules/@embedded-postgres/linux-x64/native/bin
if [ ! -e data ]; then
  (set -C; openssl rand -hex 32 > admin.pass; openssl rand -hex 32 > web.pass)
  "$bin/initdb" -D data -U postgres --pwfile=admin.pass -A scram-sha-256 --locale=C --encoding=UTF8
  "$bin/pg_ctl" -D data -l pg.log -o "-h 127.0.0.1 -p 55439 -k /workspace/.moreprice-test" -w start
  node migrate.cjs
fi
mkdir -p 'C:/Program Files (x86)/Microsoft/Edge/Application'
ln -sfn /usr/bin/chromium 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
# Arranque: bash /workspace/.moreprice-test/start.sh
# Verificación: curl -fsS http://127.0.0.1:8791/ready
