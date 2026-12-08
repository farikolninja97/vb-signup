// V1.36: two physical courts, one pooled FIFO line. No actual court assignments.
export const PHYSICAL_COURTS = 2;
const MINUTE=60000;
const DEFAULT_CYCLE=15;
const MAX_GAP=45;
const median=values=>{const a=[...values].sort((x,y)=>x-y),m=Math.floor(a.length/2);return a.length%2?a[m]:(a[m-1]+a[m])/2;};

export function queueTiming(history, sessionStart, now=Date.now(), {paused=false,fresh=true}={}) {
  const start=Date.parse(sessionStart||'');
  if(!fresh||!Array.isArray(history)||!Number.isFinite(start)||!Number.isFinite(now)||now<start) return {available:false,paused,calls:null,cycle:null,learned:false,samples:0,slots:[]};
  // A Previous action is reflected by the authoritative history on the next refresh;
  // failed/rejected rotations do not add history rows. Deduplicate history IDs.
  const seen=new Set();
  const times=history.filter(row=>{
    if(!row?.id||seen.has(row.id))return false;
    seen.add(row.id);return true;
  }).map(row=>Date.parse(row.completed_at)).filter(t=>Number.isFinite(t)&&t>=start&&t<=now+MINUTE).sort((a,b)=>a-b);
  const n=times.length;
  // Two successive calls can be seconds apart when both courts finish together.
  // Use the span across TWO calls to estimate one court cycle, not each gap.
  // Reject implausibly short spans and long idle/break gaps; use recent median.
  const spans=[];
  for(let i=2;i<n;i++){
    const span=(times[i]-times[i-2])/MINUTE;
    if(span>=4&&span<=MAX_GAP)spans.push(span);
  }
  const recent=spans.slice(-9), learned=recent.length>=3;
  const cycle=learned?Math.max(5,Math.min(MAX_GAP,median(recent))):DEFAULT_CYCLE;
  const last=times[n-1];
  // After a long inactive period we cannot tell whether either court is free.
  const stale=n>0&&now-last>Math.max(30,cycle*2)*MINUTE;
  const afterBreak=n>=2&&(last-times[n-2])>MAX_GAP*MINUTE;
  const slots=[];
  if(!stale&&!afterBreak&&!paused){
    // Anonymous forecast slots only; not court IDs or assertions of occupancy.
    for(let i=0;i<PHYSICAL_COURTS;i++){
      const t=times[n-PHYSICAL_COURTS+i];
      slots.push(t===undefined?now:Math.max(now,t+cycle*MINUTE));
    }
  }
  return {available:!stale&&!afterBreak&&!paused,paused,calls:n,cycle,learned,samples:recent.length,slots,now};
}
export function waitMinutes(model,rank){
  if(!model?.available||model.slots.length!==PHYSICAL_COURTS||!Number.isInteger(rank)||rank<1)return null;
  const slots=[...model.slots];let at=model.now;
  for(let i=0;i<rank;i++){
    slots.sort((a,b)=>a-b);at=slots[0];slots[0]=at+model.cycle*MINUTE;
  }
  return Math.max(0,(at-model.now)/MINUTE);
}
export function waitLabel(model,rank){
  if(model?.paused)return 'Queue paused';
  const m=waitMinutes(model,rank);
  if(m===null)return 'Wait estimate unavailable';
  if(m<=2)return rank<=PHYSICAL_COURTS?'Possibly up soon':'~2 min wait';
  return `~${Math.max(5,Math.round(m/5)*5)} min wait`;
}
export function timingSummary(model){
  if(model?.calls==null)return '2 shared courts · Timing unavailable';
  const calls=`${model.calls} ${model.calls===1?'team':'teams'} called this session`;
  const cycle=model.learned?`~${Math.round(model.cycle)} min estimated game cycle`:`${model.cycle} min starting estimate (learning)`;
  return `2 shared courts · ${calls} · ${cycle}${model.paused?' · Paused':!model.available?' · Wait estimates unavailable after inactivity':''}`;
}
export function openSpotsLabel(count,max){
  const spots=Math.max(0,max-count);
  return spots?`${spots} ${spots===1?'spot':'spots'} open`:'';
}
