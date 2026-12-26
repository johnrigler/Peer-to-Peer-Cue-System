const test=require("node:test"),assert=require("node:assert/strict"),C=require("../peer-core.js");
test("pairing URL round trip and deployment subpath",()=>{const link=C.invite("https://example.test/fork/peer.html?old=x#hash","id-123");assert.equal(link,"https://example.test/fork/peer.html?connect=id-123");assert.equal(C.fromLocation(link),"id-123");assert.equal(C.fromInput(link),"id-123");assert.equal(C.fromLocation("https://example.test/peer.html"),"");});
test("reject invalid IDs and unsafe URL input",()=>{for(const v of ["","<img>","id/other","javascript:alert(1)","https://example.test/peer.html","https://u:p@example.test/?connect=abc"])assert.throws(()=>C.fromInput(v));});
test("preserve legacy cue protocol and treat markup as literal message text",()=>{assert.deepEqual(C.decode("Go"),{type:"cue",value:"Go"});assert.deepEqual(C.decode("<img>"),{type:"text",value:"<img>"});assert.equal(C.decode({type:"cue"}),null);assert.equal(C.decode("x".repeat(4097)),null);assert.throws(()=>C.encodeText("Off"));assert.equal(C.encodeText("Hello"),"Hello");});
test("new IDs are single words with full random bytes, legacy IDs still accepted",()=>{const source={getRandomValues(a){for(let i=0;i<a.length;i++)a[i]=i;return a;}};assert.equal(C.sessionId(source),"000102030405060708090a0b0c0d0e0f");assert.equal(C.fromInput("abc-def-123"),"abc-def-123");const crypto=require("node:crypto").webcrypto;const ids=Array.from({length:20},()=>C.sessionId(crypto));assert(ids.every(x=>/^[0-9a-f]{32}$/.test(x)));assert.equal(new Set(ids).size,20);});

test("legacy receiver full invitation targets send.html and the bare ID is unchanged",()=>{
 const id="0123456789abcdef0123456789abcdef";
 const link=C.senderInvite("https://example.test/fork/receive.html?old=1#x",id);
 assert.equal(link,"https://example.test/fork/send.html?connect="+id);
 assert.equal(C.fromInput(link),id);assert.equal(C.fromLocation(link),id);assert.equal(C.fromInput(id),id);
 assert.equal(C.escapeText('<img src=x onerror="x">&'),"&lt;img src=x onerror=&quot;x&quot;&gt;&amp;");
});

test("unchanged receiver QR and original sender transport interoperate with manual ID",()=>{
 const fs=require("node:fs"),vm=require("node:vm"),{EventEmitter}=require("node:events"),path=require("node:path");
 const id="0123456789abcdef0123456789abcdef",sid="fedcba9876543210fedcba9876543210",base="https://example.test/fork/";
 const receiverLink=C.senderInvite(base+"receive.html",id);
 function fixture(name,href,own){
  const els=new Map(),qr=[],connected=[];
  function el(id){if(!els.has(id))els.set(id,{hidden:true,disabled:false,value:"",innerHTML:"",textContent:"",handlers:{},replaceChildren(){},addEventListener(k,v){this.handlers[k]=v;}});return els.get(id);}
  class Connection extends EventEmitter{constructor(peer){super();this.peer=peer;this.open=false;this.sent=[];}send(x){this.sent.push(x);}close(){this.open=false;this.emit("close");}}
  let peer,constructorId,constructorOptions;
  class Peer extends EventEmitter{constructor(id,options){super();constructorId=id;constructorOptions=options;this.id=id??own;this.open=false;peer=this;}connect(target,opts){const c=new Connection(target);connected.push({target,opts,c});return c;}}
  function QRCode(box,options){qr.push({box,options});}QRCode.CorrectLevel={M:0};
  const script=fs.readFileSync(path.join(__dirname,"..",name),"utf8").match(/<script type="text\/javascript">([\s\S]+?)<\/script>/)[1];
  vm.runInNewContext(script,{window:{CuePeerCore:{...C,sessionId:()=>own},location:{href}},location:{href},document:{getElementById:el},Peer,QRCode,console:{log(){}},setTimeout,alert(){},navigator:{clipboard:{writeText:async()=>{}}}});
  peer.open=true;peer.emit("open",own);
  return {el,peer,qr,connected,Connection,constructorId,constructorOptions};
 }
 const recv=fixture("receive.html",base+"receive.html",id);
 assert.equal(recv.peer.id,id);assert.equal(recv.el("receiver-id").textContent,"ID: "+id);
 assert.equal(recv.el("receiver-pairing").hidden,false);
 assert.equal(recv.qr.length,2);assert.deepEqual(recv.qr.map(x=>x.options.text),[receiverLink,id]);
 assert(recv.qr.every(x=>x.options.width===300&&x.options.height===300));
 const sender=fixture("send.html",receiverLink,sid);
 assert.equal(sender.peer.id,sid);assert.equal(sender.constructorId,null);assert.equal(sender.constructorOptions.debug,2);
 assert.equal(sender.el("receiver-id").value,"");sender.el("receiver-id").value=id;
 assert.equal(sender.connected.length,0);assert.equal(sender.el("connect-button").disabled,false);
 sender.el("connect-button").handlers.click();const conn=sender.connected[0].c;
 assert.equal(sender.connected[0].target,id);assert.equal(sender.connected[0].opts.reliable,true);
 const incoming=new recv.Connection(sid);recv.peer.emit("connection",incoming);assert.equal(recv.el("status").textContent,"Connecting…");
 incoming.open=true;incoming.emit("open");assert.equal(recv.el("status").textContent,"Connected");
 conn.open=true;conn.emit("open");sender.el("goButton").handlers.click();
 assert.deepEqual(conn.sent,["Go"]);incoming.emit("data","Go");assert.match(recv.el("go").className,/display-box go/);
 incoming.emit("data","<img onerror=x>");assert.match(recv.el("message").innerHTML,/&lt;img onerror=x&gt;/);
 // Sender is the byte-identical upstream baseline; its rendering is unchanged.
 const jay="12345678-1234-4abc-8def-000000000001";const cross=fixture("send.html",base+"send.html",sid);
 assert.equal(cross.constructorId,null);cross.el("receiver-id").value=jay;cross.el("connect-button").handlers.click();
 assert.equal(cross.connected[0].target,jay);assert.deepEqual(Object.keys(cross.connected[0].opts),["reliable"]);assert.equal(cross.connected[0].opts.reliable,true);
});

test("sender baseline is byte-identical to Jay's upstream revision",()=>{
 const fs=require("node:fs"),crypto=require("node:crypto"),path=require("node:path");
 const content=fs.readFileSync(path.join(__dirname,"..","send.html"));
 const blob=crypto.createHash("sha1").update("blob "+content.length+"\0").update(content).digest("hex");
 assert.equal(blob,"cf3a9a48c871eec052668231664458c45be9a0fd");
});
