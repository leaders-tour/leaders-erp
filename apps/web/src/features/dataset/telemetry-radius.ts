// Azimuthal equidistant projection: radial distances equal the geodesic distances
// used by the domain matcher. This map needs no tiles, keys, or network requests.
const earth=6371000,rad=Math.PI/180;
export interface RadiusPoint{lat:number;lng:number;eventId:string;accuracyM:number|null}
export function validRadiusCenter(lat:unknown,lng:unknown):lat is number{return typeof lat==='number'&&typeof lng==='number'&&Number.isFinite(lat)&&Number.isFinite(lng)&&Math.abs(lat)<=90&&Math.abs(lng)<=180;}
export function projectRadiusPoint(center:{lat:number;lng:number},point:{lat:number;lng:number}){
 const a=center.lat*rad,b=point.lat*rad,delta=(point.lng-center.lng)*rad;
 const distance=2*earth*Math.asin(Math.min(1,Math.sqrt(Math.sin((b-a)/2)**2+Math.cos(a)*Math.cos(b)*Math.sin(delta/2)**2)));
 const bearing=Math.atan2(Math.sin(delta)*Math.cos(b),Math.cos(a)*Math.sin(b)-Math.sin(a)*Math.cos(b)*Math.cos(delta));
 return {x:distance*Math.sin(bearing),y:distance*Math.cos(bearing),distance};
}
export function radiusPointState(distance:number,radius:number|null){return radius==null?'UNSET':distance<=radius?'INSIDE':'OUTSIDE';}
