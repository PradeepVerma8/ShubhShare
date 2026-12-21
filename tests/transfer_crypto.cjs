// Node 22+ native Web Crypto. Independent OpenSSL verification of the COSE profile.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {createDecipheriv, createHash} = require('node:crypto');
globalThis.window = globalThis;
require('../static/js/transfer/crypto.js');
require('../static/js/transfer/history.js');
const room = 'ab'.repeat(16);
const batch = 'cd'.repeat(16);
async function fixture(name='document.txt', value='sensitive bytes') {
    const client = await SealedFiles.createBatch();
    const key = await SealedFiles.readKey(client.secret);
    assert.equal(key.extractable, false);
    assert.equal(key.algorithm.length, 256);
    const {blob, id, part} = await client.seal(new File([value], name, {type:'text/private'}), room, batch);
    assert.equal(blob.type, 'application/octet-stream');
    const data = await blob.arrayBuffer();
    return {secret: client.secret, key, data, file: {id, size:blob.size, batch, version:1}, part};
}

test('COSE Encrypt0 A256GCM, private metadata, receipt preimage and byte-for-byte recovery', async()=>{
    const {data, secret, key, file, part} = await fixture();
    const buf = Buffer.from(data);
    assert.equal(buf.subarray(0,9).toString('hex'),'d08343a10103a1054c');
    assert.equal(buf[21],0x5a);
    assert.equal(buf.readUInt32BE(22),buf.length-26);
    for(const marker of ['sensitive bytes','text/private','document.txt',secret]) {
        assert(!buf.includes(marker) && !part.includes(marker));
    }
    const decipher = createDecipheriv('aes-256-gcm', Buffer.from(secret,'base64url'),buf.subarray(9,21));
    decipher.setAuthTag(buf.subarray(-16));
    decipher.setAAD(Buffer.concat([Buffer.from('8368456e63727970743043a101035863','hex'),
        Buffer.from('SS1'+room+batch+file.id)]));
    const plain = Buffer.concat([decipher.update(buf.subarray(26,-16)),decipher.final()]);
    const meta = JSON.parse(plain.subarray(0,2048).toString());
    assert.equal(meta.name,'document.txt');
    assert.equal(meta.type,'text/private');
    assert.equal(plain.subarray(2048).toString(),'sensitive bytes');
    assert.equal(part, file.id+'.'+createHash('sha256').update(meta.proof).digest('hex'));
    const saved = await SealedFiles.open(data, room, file, key);
    assert.equal(saved.name,meta.name);
    assert.equal(await saved.blob.text(),'sensitive bytes');
    assert.equal(saved.blob.type,'application/octet-stream');
});

test('reject missing, malformed, noncanonical and wrong keys, wrong context and corrupted envelope', async()=>{
    const {data,key,file} = await fixture();
    for(const text of ['','A'.repeat(42),'A'.repeat(42)+'B','A'.repeat(44),'!'.repeat(43)]) {
        await assert.rejects(SealedFiles.readKey(text));
    }
    const wrong = await SealedFiles.readKey((await SealedFiles.createBatch()).secret);
    await assert.rejects(SealedFiles.open(data, room, file, wrong));
    await assert.rejects(SealedFiles.open(data, room, file, null));
    await assert.rejects(SealedFiles.open(data, 'ef'.repeat(16), file, key));
    for(const extra of [{batch:room},{id:batch},{version:2},{size:1}]) {
        await assert.rejects(SealedFiles.open(data, room, {...file,...extra}, key));
    }
    for(const index of [0,5,8,9,20,21,25,26,2000,data.byteLength-17,data.byteLength-1]) {
        const corrupt = data.slice(0);
        new Uint8Array(corrupt)[index] ^= 1;
        await assert.rejects(SealedFiles.open(corrupt, room, file, key));
    }
    await assert.rejects(SealedFiles.open(data.slice(0,-16),room,file,key));
});

test('original names unlock before download for repeated uploads on one connection', async()=>{
    const client = await SealedFiles.createBatch();
    const key = await SealedFiles.readKey(client.secret);
    const other = await SealedFiles.readKey((await SealedFiles.createBatch()).secret);
    const name = "मेरी रिपोर्ट 2026.pdf";
    const source = new File(["abc"], name);
    for (const group of [batch, 'ef'.repeat(16)]) {
        const {id, sealedName} = await client.seal(source, room, group, {index:0, length:3});
        const file = {id, batch:group, sealedName};
        assert(!Buffer.from(sealedName, 'base64url').includes(name));
        assert.equal(await SealedFiles.openName(room, file, key), name);
        await assert.rejects(SealedFiles.openName(room, file, other));
        await assert.rejects(SealedFiles.openName(room, {...file, id:room}, key));
        await assert.rejects(SealedFiles.openName(room, {...file, batch:room}, key));
        await assert.rejects(SealedFiles.openName(batch, file, key));
    }
});

test('an original link or a late manual connection sees earlier uploads on single-upload servers', async()=>{
    const client = await SealedFiles.createBatch();
    const key = await SealedFiles.readKey(client.secret);
    const next = 'ef'.repeat(16);
    async function publish(id, name, earlier) {
        const {id:fid, sealedName} = await client.seal(new File(['abc'],name), room, id,
            {index:0,length:3,earlier});
        return {batch:id, files:[{id:fid,batch:id,sealedName}], completed:[], sent:true};
    }
    const first = await publish(batch,'first.txt',[]);
    const second = await publish(next,'second.txt',[batch]);
    assert(!Buffer.from(second.files[0].sealedName,'base64url').includes(batch));
    for (const scope of [batch,next]) {
        const controller = new AbortController();
        const history = createTransferHistory(async id => {
            assert.equal(id,batch);
            return first;
        },()=>({}),controller.signal);
        const list = await history.receiver(second,room,scope,key,scope===batch ? batch : null);
        assert.equal(list.batch,scope);
        assert.deepEqual(list.files.map(f=>f.batch),[batch,next]);
        assert.deepEqual(await Promise.all(list.files.map(f=>SealedFiles.openName(room,f,key))),['first.txt','second.txt']);
        const saved = {...second,files:[],completed:[{batch:next,id:second.files[0].id}]};
        assert.deepEqual((await history.receiver(saved,room,scope,key)).files,first.files);
        const other = await SealedFiles.readKey((await SealedFiles.createBatch()).secret);
        assert.deepEqual((await history.receiver(second,room,scope,other)).files,second.files);
        controller.abort();
    }
});

test('a late receiver follows older labels when the latest encrypted header is full', async()=>{
    const client = await SealedFiles.createBatch();
    const key = await SealedFiles.readKey(client.secret);
    const ids = [], stored = new Map();
    for(let i=0;i<60;i++){
        const id = i.toString(16).padStart(32,'0');
        const file = new File(['abc'], 'sample-'+i+'.txt');
        const sealed = await client.seal(file,room,id,{index:0,length:3,earlier:ids});
        assert(sealed.sealedName.length <= 2600);
        stored.set(id,{batch:id,sent:true,completed:[],files:[{batch:id,id:sealed.id,sealedName:sealed.sealedName}]});
        ids.push(id);
    }
    let calls = 0;
    const history = createTransferHistory(async id=>{calls++;return stored.get(id)},()=>({}),new AbortController().signal);
    const latest = stored.get(ids.at(-1));
    const list = await history.receiver(latest,room,latest.batch,key);
    assert.deepEqual(list.files.map(file=>file.batch),ids);
    calls=0;
    await history.receiver(latest,room,latest.batch,key);
    assert(calls<=4);
});

test('safe long, decomposed and joined Unicode names keep their exact spelling and extension', async()=>{
    for (const name of ["a".repeat(175)+".pdf", "Cafe\u0301 2026.txt", "👩‍💻 रिपोर्ट.pdf"]) {
        const item = await fixture(name);
        assert.equal((await SealedFiles.open(item.data,room,item.file,item.key)).name, name);
    }
});

test('fresh sender keys, distinct IVs, safe filenames, empty and 10 MiB round trips', async()=>{
    const client = await SealedFiles.createBatch();
    const ivs = new Set();
    for(let n=0;n<100;n++){
        const {blob}=await client.seal(new File(['same'],'x'),room,batch);
        const iv=Buffer.from(await blob.slice(9,21).arrayBuffer()).toString('hex');
        assert(!ivs.has(iv));
        ivs.add(iv);
    }
    const sample = await fixture('../evil\u202etxt.html','');
    assert(client.secret!==sample.secret);
    const clean=await SealedFiles.open(sample.data,room,sample.file,sample.key);
    assert.equal(clean.blob.size, 0);
    assert(!/[\\/\u202e]/.test(clean.name));
    assert(clean.name.endsWith('.download'));
    for(const name of ["budget.xlsm", "installer.apk", "notes.PIF"]) {
        const item = await fixture(name,"test");
        assert.equal((await SealedFiles.open(item.data,room,item.file,item.key)).name,name+".download");
    }
    const bytes=new Uint8Array(10*1024**2).fill(18);
    const limit=await fixture('限度.bin',bytes);
    const result=await SealedFiles.open(limit.data,room,limit.file,limit.key);
    assert.deepEqual(new Uint8Array(await result.blob.arrayBuffer()),bytes);
});
