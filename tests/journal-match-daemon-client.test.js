import assert from 'node:assert/strict';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {JournalMatchDaemonClient} from '../compute-server/journal-match-daemon-client.mjs';

test('journal matching reuses one process and survives a rejected request',async t=>{
  const directory=await mkdtemp(path.join(os.tmpdir(),'shiye-journal-daemon-test-'));
  t.after(()=>rm(directory,{recursive:true,force:true}));
  const script=path.join(directory,'mock.py');
  await writeFile(script,`import json, sys
print(json.dumps({'ready': True}), flush=True)
for line in sys.stdin:
    request = json.loads(line)
    print(json.dumps({'id': request['id'], 'ok': request['args'][0] != 'fail',
                      'error': 'expected'}), flush=True)
`);
  const client=new JournalMatchDaemonClient('/usr/bin/python3',{scriptPath:script});
  t.after(()=>client.stop());
  await client.start();
  const pid=client.child.pid;
  await Promise.all([client.run(['first']),client.run(['second'])]);
  await assert.rejects(client.run(['fail']),/expected/);
  await client.run(['after-error']);
  assert.equal(client.child.pid,pid);
  await client.stop();
  assert.equal(client.child,null);
});
