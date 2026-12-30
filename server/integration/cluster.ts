import type { TestContext } from 'node:test'
import { execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { appendFileSync, existsSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Pool } from 'pg'

async function availablePort() {
  const socket = createServer()
  await new Promise<void>((resolve,reject) => socket.once('error',reject).listen(0,'127.0.0.1',resolve))
  const address = socket.address()
  socket.close()
  if (!address || typeof address === 'string') throw Error('No loopback port')
  return address.port
}

// Always initialize a new throwaway cluster. Never reuse a user's database or connection string.
export async function startCluster(t: TestContext) {
  const bin = process.env.PG_BIN || ''
  const command = (program:string, args:string[], vars:NodeJS.ProcessEnv={}) =>
    execFileSync(join(bin, process.platform==='win32' ? program+'.exe' : program), args,{
      // On Windows the child postmaster can inherit a pipe and keep execFileSync open.
      windowsHide:true, timeout:45000, stdio:program==='pg_ctl' ? 'ignore':'pipe', env:{...process.env,...vars}
    })
  const temp = realpathSync(tmpdir())
  const dir = mkdtempSync(join(temp, 'genealogy-test-'))
  const data = join(dir,'data')
  t.after(() => {
    if (existsSync(join(data,'postmaster.pid'))) command('pg_ctl',['-D',data,'-m','fast','-w','stop'])
    if (dirname(dir) !== temp || !basename(dir).startsWith('genealogy-test-') || realpathSync(dir) !== dir) {
      throw Error('Unexpected temporary test directory')
    }
    rmSync(dir,{recursive:true,force:false,maxRetries:3})
  })
  const port = await availablePort()
  const host = '127.0.0.1'
  const secret = () => randomBytes(24).toString('hex')
  const password=secret(), owner=secret(), api=secret()
  const pwFile=join(dir,'init-password')
  writeFileSync(pwFile,password+'\n',{mode:0o600})
  command('initdb',['-D',data,'-U','postgres','-A','scram-sha-256','-E','UTF8','--locale=C',
    '--no-sync','--pwfile='+pwFile])
  appendFileSync(join(data,'postgresql.conf'),"\nlisten_addresses = '127.0.0.1'\nport = "+port+"\nunix_socket_directories = ''\n")
  command('pg_ctl',['-D',data,'-l',join(dir,'postgres.log'),'-w','start'])
  const db = 'genealogy_dev'
  const psql = ['-X','-h',host,'-p',String(port),'-U','postgres','-v','ON_ERROR_STOP=1']
  command('psql',[...psql,'-d','postgres','-c','CREATE DATABASE genealogy_dev'],{PGPASSWORD:password})
  const roles = fileURLToPath(new URL('../../../deploy/init-roles.sql',import.meta.url))
  command('psql',[...psql,'-d',db,'-f',roles],{PGPASSWORD:password,OWNER_PASSWORD:owner,API_PASSWORD:api})

  const connect = (user:string, pwd:string) => new Pool({
    user,password:pwd,host,port,database:db,connectionTimeoutMillis:3000,ssl:false
  })
  const admin = connect('genealogy_owner',owner)
  const runtime = connect('genealogy_api',api)
  // Restore into a separate scratch database in this test cluster. Keep only
  // graph material, never copy sessions or old permissions into the live database.
  const dump = (full:boolean) => {
    const args = ['-h',host,'-p',String(port),'-U','postgres']
    const scratch = full?'genealogy_full_review':'genealogy_review'
    const file = join(dir,full?'snapshot.dump':'graph.dump')
    command('pg_dump',[...args,'-d',db,'-Fc',...(full?['--exclude-table-data=public.sessions']:['-t','public.persons','-t','public.relations']),'-f',file],
      {PGPASSWORD:password})
    return () => {
      command('psql',[...psql,'-d','postgres','-c','CREATE DATABASE '+scratch],{PGPASSWORD:password})
      command('pg_restore',[...args,'-d',scratch,'--no-owner','--no-acl','--exit-on-error',
        ...(full?[]:['--section=pre-data','--section=data']),file],{PGPASSWORD:password})
      return new Pool({host,port,user:'postgres',password,database:scratch,connectionTimeoutMillis:3000,ssl:false})
    }
  }
  return {admin,runtime,host,port,db,owner,dumpGraph:()=>dump(false),dumpDatabase:()=>dump(true)}
}
