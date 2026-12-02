import {request} from 'node:https';
import type {LookupFunction} from 'node:net';

// The HTTPS request uses the validated address without resolving the name again.
// The URL keeps the hostname for the Host header and TLS certificate/SNI checks.
export function pinnedLookup(address:{address:string;family:number}):LookupFunction{
 return (_hostname,options,callback)=>{
  if(typeof options==='object'&&options.all)callback(null,[address]);
  else callback(null,address.address,address.family);
 };
}
export function pinnedDownload(url:URL,address:{address:string;family:number},signal:AbortSignal){
 return new Promise<{ok:boolean;body:AsyncIterable<Uint8Array>}>((resolve,reject)=>{
  const req=request(url,{method:'GET',agent:false,lookup:pinnedLookup(address),signal},res=>{
   const ok=(res.statusCode??0)>=200&&(res.statusCode??0)<300;
   if(!ok)res.resume();
   resolve({ok,body:res});
  });
  req.on('error',reject);
  req.end();
 });
}
