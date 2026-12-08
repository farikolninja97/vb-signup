// Shared public bell UI for the main page and kiosk. Server is authoritative.
export const BELL_TOOLTIP='This will notify an admin to go to the next team.';
export const bellMarkup=`<span class="v138-bell-wrap" title="${BELL_TOOLTIP}"><button type="button" class="v138-bell" data-next-bell disabled title="${BELL_TOOLTIP}" aria-label="${BELL_TOOLTIP}"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/></svg><span data-bell-count></span></button></span>`;
export function createNextBell(db, {snapshot,blocked,isAdmin=()=>false,refresh=()=>{},notify=()=>{}}){
 let state=null,deadline=0,busy=false,toggling=false;
 const checkbox=()=>document.getElementById('disableNextBell');
 const settingStatus=()=>document.getElementById('nextBellAdminStatus');
 function apply(data){
  if(!data||typeof data.enabled!=='boolean'||!Number.isFinite(Number(data.version)))return;
  if(state&&Number(data.version)<Number(state.version))return;
  const end=performance.now()+Math.max(0,Number(data.remaining)||0)*1000;
  // An older response for the same version cannot restart the timer.
  deadline=state&&Number(data.version)===Number(state.version)?Math.min(deadline,end):end;
  state=data;paint();
 }
 function paint(){
  const remaining=Math.max(0,Math.ceil((deadline-performance.now())/1000));
  const reason=!state?'Bell unavailable':!state.enabled?'Bell disabled by admin':!navigator.onLine?'Offline':busy?'Sending request…':blocked()||!snapshot()?.p_next?'Queue unavailable':remaining?`Shared cooldown: ${remaining}s`:'';
  for(const button of document.querySelectorAll('[data-next-bell]')){
   const disabled=Boolean(reason);button.disabled=disabled;
   button.dataset.bellState=!state||!state.enabled?'disabled':remaining?'cooldown':disabled?'unavailable':'ready';
   const count=button.querySelector('[data-bell-count]');if(count)count.textContent=state?.enabled&&remaining?`${remaining}s`:'';
   const label=BELL_TOOLTIP+(reason?' '+reason+'.':'');button.title=label;button.setAttribute('aria-label',label);button.parentElement.title=label;
  }
  const input=checkbox();if(input){input.disabled=!state||!isAdmin()||toggling;if(state&&!toggling)input.checked=!state.enabled;}
 }
 async function ring(){
  const expected=snapshot();if(!db||!state?.enabled||busy||blocked()||!expected?.p_next||performance.now()<deadline||!navigator.onLine)return;
  busy=true;paint();
  try{const {data,error}=await db.rpc('vb_next_bell_ring_v138',expected);if(error)throw error;apply(data?.state);notify(data?.message||'Bell notification service unavailable.',!data?.ok);refresh();}
  catch{notify('Bell request could not be confirmed. Check the queue or contact an admin.',true);refresh();}
  finally{busy=false;paint();}
 }
 async function toggle(){
  const input=checkbox();if(!db||!state||!input||!isAdmin()||toggling)return;
  const requested=!input.checked;toggling=true;paint();
  try{const {data,error}=await db.rpc('vb_next_bell_set_v138',{p_enabled:requested});if(error||typeof data?.enabled!=='boolean')throw error||Error('No response');apply(data);if(settingStatus())settingStatus().textContent=data.enabled?'Next-team bell enabled for everyone.':'Next-team bell disabled for everyone.';refresh();}
  catch{if(settingStatus())settingStatus().textContent='Unable to save bell setting. Refresh and try again.';refresh();}
  finally{toggling=false;paint();}
 }
 document.addEventListener('click',event=>{if(event.target.closest?.('[data-next-bell]'))void ring();});
 checkbox()?.addEventListener('change',()=>void toggle());
 if(db){setInterval(()=>{if(!document.hidden)paint();},500);window.addEventListener('online',paint);window.addEventListener('offline',paint);document.addEventListener('visibilitychange',paint);}
 return {apply,paint};
}
