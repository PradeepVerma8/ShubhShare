// Ordered, reliable DataChannels. Only one sealed part is in flight per peer.
// The receiver returns the embedded random proof after authenticating each part.
(() => {
    "use strict";
    const check = ok => { if (!ok) throw Error("integrity"); };
    const step = Math.min(1024 * 1024, Number(document.body.dataset.partBytes));
    const hex = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), b=>b.toString(16).padStart(2,"0")).join("");
    const wait = ms => new Promise(resolve=>setTimeout(resolve,ms));
    const send = (ch, data) => ch.send(JSON.stringify(data));
    const digest = async proof => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",
        new TextEncoder().encode(proof))), b=>b.toString(16).padStart(2,"0")).join("");
    function peer(fail, iceServers=[]) {
        const pc = new RTCPeerConnection({iceServers});
        const state = {pc, closed:false, close(){
            state.closed=true;
            clearTimeout(state.timer);
            if(state.channel){
                state.channel.onopen=state.channel.onmessage=state.channel.onerror=state.channel.onclose=null;
                state.channel.close();
            }
            pc.onconnectionstatechange=pc.ondatachannel=null;
            pc.close();
        }};
        function broken(e) {
            if (state.closed) return;
            state.close();
            fail(e);
        }
        state.touch = () => {
            clearTimeout(state.timer);
            // On slow links the proof can take longer than a minute. Only
            // count idle time while the browser's outbound queue is stalled.
            let queued=state.channel?.bufferedAmount;
            state.timer=setTimeout(function idle(){
                const remaining=state.channel?.bufferedAmount;
                if(!state.closed && remaining<queued){
                    queued=remaining;
                    state.timer=setTimeout(idle,60000);
                }else broken();
            },60000);
        };
        state.timer=setTimeout(broken,25000);
        pc.onconnectionstatechange=()=>{if(pc.connectionState==="failed") broken();};
        state.attach=(ch, process)=>{
            state.channel=ch;
            ch.addEventListener("open",state.touch,{once:true});
            ch.binaryType="arraybuffer";
            let queue=Promise.resolve();
            ch.onmessage=event=>{
                state.touch();
                queue=queue.then(()=>!state.closed && process(typeof event.data==="string" ?
                    JSON.parse(event.data) : event.data)).catch(broken);
            };
            ch.onerror=ch.onclose=()=>broken();
        };
        state.describe=async desc=>{
            await pc.setLocalDescription(desc);
            for(let i=0;i<100 && pc.iceGatheringState!=="complete";i++) await wait(50);
            return pc.localDescription.sdp;
        };
        return state;
    }

    async function transmit(link, files, room, id, offer, progress, done, cursor) {
        const {pc}=link;
        const cipher=await SealedFiles.createBatch();
        const total=files.reduce((n,f)=>n+f.size,0);
        pc.ondatachannel=({channel:ch})=>{
            if (link.channel || ch.label!=="files") return ch.close();
            let file=0, offset=0, bytes=0, expected, pending, started=false, partId;
            link.attach(ch, async msg=>{
                if (!started) {
                    if (msg.file===files.length && msg.offset===0 && cursor.sent===total) {
                        check(msg.proof && await digest(msg.proof)===cursor.expected);
                        progress(total,total,files.at(-1).name,files.length);
                        await done();
                        return;
                    }
                    check(msg.publicKey && Number.isInteger(msg.file) && msg.file>=0 && msg.file<files.length);
                    file=msg.file;
                    offset=msg.offset;
                    check(Number.isSafeInteger(offset) && offset>=0 && offset<files[file].size && offset%step===0);
                    bytes=files.slice(0,file).reduce((n,f)=>n+f.size,0)+offset;
                    // A channel may have closed just after decryption, before its
                    // acknowledgement arrived. Require that part's proof to advance.
                    check(bytes===0 || bytes===cursor.bytes ||
                        (bytes===cursor.sent && msg.proof && await digest(msg.proof)===cursor.expected));
                    cursor.bytes=bytes;
                    await devicePairing.complete(async (_,data)=>send(ch,{envelope:data.envelope,total,count:files.length}),
                        {id,publicKey:msg.publicKey},room,id,cipher);
                    started=true;
                } else {
                    check(expected && msg.file===file && msg.offset===offset && await digest(msg.proof)===expected);
                    expected=null;
                    offset+=pending;
                    bytes+=pending;
                    if(offset===files[file].size){file++; offset=0; partId=null;}
                    progress(bytes,total,files[msg.file].name,file);
                    if(file===files.length){
                        check(bytes===total && msg.complete===true);
                        await done();
                        return;
                    }
                }
                const f=files[file];
                if(offset===0) progress(bytes,total,f.name,file);
                const slice=new File([f.slice(offset,offset+step)],f.name,{type:f.type});
                pending=slice.size;
                cursor.sent=bytes+pending;
                const sealed=await cipher.seal(slice,room,id,{id:partId,index:offset/step,length:f.size});
                if(link.closed) return;
                partId=sealed.id;
                expected=sealed.part.split(".")[1];
                cursor.expected=expected;
                const buf=await sealed.blob.arrayBuffer();
                send(ch,{file,offset,length:f.size,size:buf.byteLength,id:partId});
                for(let i=0;i<buf.byteLength;i+=16384){
                    while(ch.bufferedAmount>262144 && !link.closed) await wait(10);
                    if(link.closed) return;
                    ch.send(new Uint8Array(buf,i,Math.min(16384,buf.byteLength-i)));
                    if(i%262144===0 || i+16384>=buf.byteLength) link.touch();
                }
            });
        };
        await pc.setRemoteDescription({type:"offer",sdp:offer});
        return link.describe(await pc.createAnswer());
    }

    async function receive(link, room, id, state, ui) {
        const ch=link.pc.createDataChannel("files");
        let key, header, buffer, used, request;
        const pair=devicePairing.requestAccess(async (_,data)=>{
            request=data.publicKey;
            return {id};
        },room,id);
        pair.catch(()=>ch.close());
        ch.onopen=()=>pair.then(()=>send(ch,{publicKey:request,file:state.file,offset:state.offset,
            proof:state.proof})).catch(()=>ch.close());
        link.attach(ch, async msg=>{
            if (!key) {
                check(msg.envelope && Number.isSafeInteger(msg.total) && msg.total>0 &&
                    Number.isInteger(msg.count) && msg.count>0 && msg.count<=1000);
                key=await (await pair).open(msg.envelope);
                state.total=msg.total;
                state.count=msg.count;
                return;
            }
            if (!header) {
                check(msg.file===state.file && msg.offset===state.offset && Number.isSafeInteger(msg.length) &&
                    msg.length>state.offset && msg.size===Math.min(step,msg.length-state.offset)+2090);
                header=msg;
                buffer=new Uint8Array(msg.size);
                used=0;
                return;
            }
            check(msg instanceof ArrayBuffer && msg.byteLength>0);
            buffer.set(new Uint8Array(msg),used);
            used+=msg.byteLength;
            if(used<buffer.length) return;
            const h=header;
            header=null;
            ui.status("Verifying");
            const result=await SealedFiles.open(buffer.buffer,room,{version:1,batch:id,id:h.id,
                size:h.size,index:h.offset/step,length:h.length},key).catch(()=>{throw Error("integrity");});
            buffer=null;
            check(result.blob.size===Math.min(step,h.length-state.offset));
            if(link.closed) return;
            if(!state.offset && h.length>32*1024*1024 && window.showSaveFilePicker){
                clearTimeout(link.timer);
                state.writer=await ui.pick(result.name);
                if(link.closed){await state.writer.abort();state.writer=null;return;}
                link.touch();
            }
            if(link.closed) return;
            if(state.writer) await state.writer.write(result.blob);
            else state.parts.push(result.blob);
            state.offset+=result.blob.size;
            state.bytes+=result.blob.size;
            const finished=state.offset===h.length;
            const complete=finished && state.file+1===state.count;
            check(complete ? state.bytes===state.total : state.bytes<state.total);
            if(finished){
                if(state.writer) await state.writer.close();
                else ui.save(new Blob(state.parts),result.name);
                state.writer=null;
                state.parts=[];
                state.offset=0;
                state.file++;
            }
            ui.progress(state.bytes,state.total,result.name);
            state.proof=result.proof;
            send(ch,{proof:result.proof,file:h.file,offset:h.offset,complete});
            if(complete) ui.status("Verifying receipt…");
        });
        return link.describe(await link.pc.createOffer());
    }
    window.DirectFiles={peer,transmit,receive,hex};
})();
