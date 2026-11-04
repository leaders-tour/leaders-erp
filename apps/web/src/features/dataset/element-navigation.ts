/** Bounded local ancestry; never accept a return URL from query input. */
const validId=(id:string)=>/^[A-Za-z0-9_-]{1,191}$/.test(id);
export function elementTrail(params:URLSearchParams):string[]{
 try{const raw=params.get('returnTrail');if(raw){const value:unknown=JSON.parse(raw);return Array.isArray(value)&&value.length<=20&&value.every(id=>typeof id==='string'&&validId(id))?value:[];}}catch{return [];}
 const old=params.get('returnSet');return old&&validId(old)?[old]:[];
}
export function elementBlockReturn(params:URLSearchParams){const id=params.get('returnBlock');return id&&validId(id)?id:null;}
export function elementPath(id:string,trail:string[]=[],block:string|null=null){
 if(!validId(id)||trail.length>20||!trail.every(validId))throw Error('편집 복귀 경로를 확인해주세요.');
 const q=new URLSearchParams();if(block&&validId(block))q.set('returnBlock',block);if(trail.length)q.set('returnTrail',JSON.stringify(trail));
 return `/dataset/elements/${encodeURIComponent(id)}${q.size?'?'+q:''}`;
}
export function childElementPath(id:string,parent:string,params:URLSearchParams){return elementPath(id,[...elementTrail(params),parent],elementBlockReturn(params));}
export function parentElementPath(params:URLSearchParams){const trail=elementTrail(params),parent=trail.pop();const block=elementBlockReturn(params);return parent?elementPath(parent,trail,block):block?`/dataset/blocks?editor=${encodeURIComponent(block)}`:'/dataset/elements';}
export function elementPlaceReturn(id:string,params:URLSearchParams){
 const q=new URLSearchParams({editor:id}),trail=elementTrail(params);const block=elementBlockReturn(params);if(block)q.set('returnBlock',block);if(trail.length)q.set('returnTrail',JSON.stringify(trail));return `/dataset/elements?${q}`;
}
export function validElementPlaceReturn(path:string,id:string){
 if(!validId(id))return false;
 const [base,search]=path.split('?');if(base!=='/dataset/elements'||!search)return false;
 const q=new URLSearchParams(search);return q.get('editor')===id&&path===elementPlaceReturn(id,q);
}
