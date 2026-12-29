// The receiver keeps a temporary, non-exportable private key in this tab.
// Each connection is scoped to a single sender batch by the server.
(() => {
    "use strict";
    const encoder = new TextEncoder();
    const algorithm = {name:"RSA-OAEP", hash:"SHA-256"};
    const label = (room, batch, id) => encoder.encode(["SHUBH-SHARE-pair-v1", room, batch, id].join("/"));

    async function requestAccess(api, room, batch) {
        const pair = await crypto.subtle.generateKey({
            ...algorithm, modulusLength:3072, publicExponent:new Uint8Array([1,0,1])
        }, false, ["encrypt","decrypt"]);
        const {n} = await crypto.subtle.exportKey("jwk", pair.publicKey);
        const {id, batch:assigned} = await api("/transfer/request-access", {publicKey:n, batch});
        return {
            id,
            async open(envelope) {
                const bytes = Uint8Array.from(atob(envelope.replace(/-/g,"+").replace(/_/g,"/")), c=>c.charCodeAt(0));
                const raw = await crypto.subtle.decrypt({name:algorithm.name, label:label(room,batch || assigned,id)}, pair.privateKey, bytes);
                try { return await SealedFiles.readKey(new TextDecoder().decode(raw)); }
                finally { new Uint8Array(raw).fill(0); }
            }
        };
    }

    async function seal(request, room, batch, secret) {
        const key = await crypto.subtle.importKey("jwk", {
            kty:"RSA", n:request.publicKey, e:"AQAB"
        }, algorithm, false, ["encrypt"]);
        if (key.algorithm.modulusLength !== 3072) throw new Error("Unsupported device");
        const bytes = encoder.encode(secret);
        try {
            const sealed = await crypto.subtle.encrypt({name:algorithm.name, label:label(room,batch,request.id)}, key, bytes);
            return btoa(String.fromCharCode(...new Uint8Array(sealed))).replace(/\+/g,"-").replace(/\//g,"_");
        } finally { bytes.fill(0); }
    }

    async function complete(api, request, room, batch, cipher) {
        const envelope = await seal(request, room, batch, cipher.secret);
        await api("/transfer/complete-pairing", {id:request.id, batch, envelope});
    }
    window.devicePairing = Object.freeze({requestAccess, complete});
})();
