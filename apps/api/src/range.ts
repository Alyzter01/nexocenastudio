// Unknown units, malformed ranges and unsupported multipart ranges are ignored.
// Only a valid, unsatisfiable single range produces a 416 response.
type RangeResult={kind:'ignore'}|{kind:'unsatisfiable'}|{kind:'range';start:number;end:number};
const normalize=(value:string)=>value.replace(/^0+/,'')||'0';
const compare=(a:string,b:string)=>a.length-b.length||(a===b?0:a<b?-1:1);
export function parseByteRange(header:string,size:number):RangeResult{
 if(!Number.isSafeInteger(size)||size<=0)return {kind:'ignore'};
 const match=/^bytes=(\d*)-(\d*)$/i.exec(header.trim());
 if(!match||(!match[1]&&!match[2]))return {kind:'ignore'};
 const limit=String(size),last=String(size-1);
 if(!match[1]){
  const suffix=normalize(match[2]);
  if(suffix==='0')return {kind:'unsatisfiable'};
  return {kind:'range',start:compare(suffix,limit)>=0?0:size-Number(suffix),end:size-1};
 }
 const first=normalize(match[1]),end=match[2]?normalize(match[2]):undefined;
 if(end!==undefined&&compare(end,first)<0)return {kind:'ignore'};
 if(compare(first,limit)>=0)return {kind:'unsatisfiable'};
 return {kind:'range',start:Number(first),end:end===undefined||compare(end,last)>=0?size-1:Number(end)};
}
