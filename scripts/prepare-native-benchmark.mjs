import { note, small, attachments } from './benchmark-fixture.mjs';
import { deflateSync } from 'node:zlib';
import { mkdir, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { homedir } from 'node:os';
import { resolve } from 'node:path';
// A different Tauri identifier selects a different Application Support directory.
const root = resolve(homedir(), 'Library/Application Support/com.shihao.revisionnotes.benchmark');
const processes = spawnSync('ps', ['-axo', 'command='], { encoding:'utf8' });
if (processes.status !== 0) throw new Error('Cannot check whether the benchmark app is closed');
if (processes.stdout.split('\n').some(line => line.includes('Revision Notes Benchmark.app/Contents/MacOS/'))) {
  throw new Error('Quit Revision Notes Benchmark.app before resetting its isolated fixture');
}
await mkdir(root, { recursive:true });
const raw=Buffer.alloc(600*(800*4+1));let random=42;
for(let y=0;y<600;y++)for(let x=0;x<800;x++){random=(Math.imul(random,1664525)+1013904223)|0;const i=y*(800*4+1)+1+x*4;raw[i]=(random>>>24)&255;raw[i+1]=(random>>>16)&255;raw[i+2]=(random>>>8)&255;raw[i+3]=255;}
function crc(data){let result=0xffffffff;for(const value of data){result^=value;for(let i=0;i<8;i++)result=(result>>>1)^((result&1)?0xedb88320:0);}return (result^0xffffffff)>>>0;}
function chunk(type,data){const name=Buffer.from(type),n=Buffer.alloc(4),sum=Buffer.alloc(4);n.writeUInt32BE(data.length);sum.writeUInt32BE(crc(Buffer.concat([name,data])));return Buffer.concat([n,name,data,sum]);}
const header=Buffer.alloc(13);header.writeUInt32BE(800);header.writeUInt32BE(600,4);header[8]=8;header[9]=6;
const image=Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),chunk('IDAT',deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]);
const audio=Buffer.alloc(44+16000*2*5);audio.write('RIFF');audio.writeUInt32LE(audio.length-8,4);audio.write('WAVE',8);audio.write('fmt ',12);audio.writeUInt32LE(16,16);audio.writeUInt16LE(1,20);audio.writeUInt16LE(1,22);audio.writeUInt32LE(16000,24);audio.writeUInt32LE(32000,28);audio.writeUInt16LE(2,32);audio.writeUInt16LE(16,34);audio.write('data',36);audio.writeUInt32LE(audio.length-44,40);for(let i=0;i<80000;i++)audio.writeInt16LE(Math.round(Math.sin(i*440*2*Math.PI/16000)*6000),44+i*2);
await writeFile(resolve(root,'fixture.json'),JSON.stringify({note,small,attachments}));await writeFile(resolve(root,'fixture.png'),image);await writeFile(resolve(root,'fixture.wav'),audio);
const python=String.raw`
import sqlite3,json,pathlib,sys,shutil
root=pathlib.Path(sys.argv[1]); data=json.loads((root/'fixture.json').read_text());path=root/'notes.sqlite'
# This script never resolves the regular app's database or writes to it.
assert root.name=='com.shihao.revisionnotes.benchmark'
for suffix in ['', '-wal', '-shm']:(root/('notes.sqlite'+suffix)).unlink(missing_ok=True)
c=sqlite3.connect(path)
c.executescript('CREATE TABLE notes(id TEXT PRIMARY KEY,title TEXT NOT NULL,text TEXT NOT NULL,content TEXT NOT NULL,created_at INTEGER NOT NULL,updated_at INTEGER NOT NULL,deleted_at INTEGER);CREATE TABLE attachments(id TEXT PRIMARY KEY,note_id TEXT NOT NULL REFERENCES notes(id),name TEXT NOT NULL,mime TEXT NOT NULL,data BLOB NOT NULL);CREATE INDEX notes_updated ON notes(updated_at DESC);PRAGMA user_version=1;')
for n in [data['note'],data['small']]:c.execute('INSERT INTO notes VALUES(?,?,?,?,?,?,?)',(n['id'],n['title'],n['text'],json.dumps(n['content'],ensure_ascii=False,separators=(',',':')),n['createdAt'],n['updatedAt'],n['deletedAt']))
for a in data['attachments']:c.execute('INSERT INTO attachments VALUES(?,?,?,?,?)',(a['id'],a['noteId'],a['name'],a['mime'],(root/('fixture.png' if a['mime'].startswith('image') else 'fixture.wav')).read_bytes()))
c.commit();c.close()
`;
const result=spawnSync('python3',['-c',python,root],{stdio:'inherit'});if(result.status!==0)throw new Error('Fixture preparation failed');
await writeFile(resolve(root,'run.json'),JSON.stringify({label:process.argv[2]??'before',run:Number(process.argv[3]??0)}));
console.log(JSON.stringify({root,sections:500,strokes:4000,images:42,audio:20,mediaBytes:image.length*42+audio.length*20}));
