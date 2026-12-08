import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';
import { createNextBell, bellMarkup } from './next-bell.js?v=V1.38';

import { queueTiming, waitLabel, timingSummary, openSpotsLabel } from './queue-timing.js?v=V1.36';

// Kiosk displays public rosters; Next requires approved Supabase admin login.
const $ = id => document.getElementById(id);
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, character => ({
  '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
}[character]));
const configOkay = typeof SUPABASE_URL === 'string' && SUPABASE_URL.startsWith('https://') &&
  !SUPABASE_URL.includes('YOUR_') && !SUPABASE_URL.endsWith('/rest/v1/') &&
  typeof SUPABASE_ANON_KEY === 'string' && SUPABASE_ANON_KEY.length > 20 &&
  !SUPABASE_ANON_KEY.includes('YOUR_');
const db = configOkay ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY) : null;
const TOPIC = 'vb:intermediate-queue:v1'; // Same public broadcast topic as the main app.
const FALLBACK_MS = 60_000;
let channel = null;
let isLive = false;
let busy = false;
let kioskAdmin = false;
let kioskMaintenancePaused = false;
let kioskMaintenanceUnlocked = false;
function syncKioskMaintenanceUI(){
  if(!kioskMaintenancePaused || !kioskAdmin)kioskMaintenanceUnlocked=false;
  const showOverlay=kioskMaintenancePaused && !(kioskAdmin && kioskMaintenanceUnlocked);
  $('kioskMaintenanceOverlay').classList.toggle('hidden',!showOverlay);
  $('kioskMaintenanceBanner').classList.toggle('hidden',!kioskMaintenancePaused || !kioskAdmin || !kioskMaintenanceUnlocked);
  const toggle=$('kioskMaintenanceToggle');
  toggle.hidden=!kioskAdmin;
  toggle.textContent=kioskMaintenancePaused?'▶ Resume Queue':'⛔ Pause Queue';
  toggle.disabled=busy;
  $('kioskMaintenanceAdminAccess').textContent=kioskAdmin?'⚙ View kiosk controls (keep paused)':'🔒 Admin sign in';
  document.documentElement.classList.toggle('maintenance-locked',showOverlay);
}
let isLoading = false;
let needsAnotherLoad = false;
let reloadTimer = null;
let retryTimer = null;
let lastReload = 0;
let waiting = [];
let hasHistory = false;
let previousTeam = null;
let registrationClosed = false;
let sessionStartedAt = null;
let rotationRevision = null;
let timingHistory=null,timingReadAt=0;
function kioskTiming(){return queueTiming(timingHistory,sessionStartedAt,Date.now(),{paused:kioskMaintenancePaused,fresh:timingReadAt>0&&Date.now()-timingReadAt<120000&&navigator.onLine});}
function refreshKioskTiming(){
  const model=kioskTiming();
  $('kioskTimingSummary').textContent=timingSummary(model);
  document.querySelectorAll('[data-v136-wait]').forEach(el=>{el.textContent=waitLabel(model,Number(el.dataset.v136Wait));});
}
let maxSize = 6;
let themeName = 'default';
// Fail closed: do not reveal preferred positions until settings explicitly permit them.
let showPlayerPositions = false;
let lastAnnouncedQueueId = null;
document.documentElement.dataset.positions = 'hidden';

function status(message, isError=false) {
  $('kioskStatus').textContent = message;
  $('kioskStatus').dataset.error = String(isError);
}
function connection(value) {
  const text = {
    connecting:'◌ Connecting', live:'● Live updates', fallback:'◌ Backup refresh · 60s',
    offline:'○ Offline', paused:'◌ Paused'
  };
  $('kioskConnection').textContent = text[value] || text.fallback;
  $('kioskConnection').dataset.state = value;
}
function updateKioskDayControls() {
  const button=$('kioskResumeDay');
  button.hidden = !db || !kioskAdmin || !registrationClosed || busy;
  const label=$('kioskDayStatus');
  label.textContent=registrationClosed?'🔒 Signups closed':'● Signups open';
  label.dataset.state=registrationClosed?'closed':'open';
}
function showActions() {
  $('kioskPrevious').disabled = busy || !db || kioskMaintenancePaused || !hasHistory;
  $('kioskNext').disabled = busy || !db || kioskMaintenancePaused || waiting.length === 0;
  $('kioskNext').innerHTML = 'Next Team <span class="kiosk-action-icon" aria-hidden="true">▶</span>';
  updateKioskDayControls();
  syncKioskMaintenanceUI();
  nextBell.paint();
}
function kioskSubLabel(person) {
  return person.isSub ? 'SUB' : (person.subLabel || '');
}
function kioskSubBadge(person,cssClass) {
  const label=kioskSubLabel(person);
  return label ? `<span class="${cssClass}" title="Player may still be on court">${escapeHtml(label)}</span>` : '';
}
function renderFollowingTeams(timing=kioskTiming()) {
  const upcoming = waiting.slice(1, 3);
  const list = $('kioskFollowingTeams');
  if (!upcoming.length) {
    list.innerHTML = '<p class="kiosk-next-empty">No teams waiting behind this one.</p>';
    return;
  }
  list.innerHTML = upcoming.map((team, index) => {
    const players = team.members.length
      ? `<ul class="kiosk-next-players">${team.members.map(person => `<li class="${kioskSubLabel(person)?'kiosk-public-sub':''}" title="${escapeHtml(person.name)}"><span>${escapeHtml(person.name)}</span>${kioskSubBadge(person,'kiosk-next-sub')}</li>`).join('')}</ul>`
      : '<div class="kiosk-next-empty-roster">No players signed up yet</div>';
    return `<section class="kiosk-next-team${team.members.length<maxSize?' v136-incomplete':''}" role="region" tabindex="0" aria-label="${escapeHtml(team.name)} player list, scroll to see all names">
      <div class="kiosk-next-team-heading"><strong>${escapeHtml(team.name)}</strong><span>${team.members.length}/${maxSize}</span></div>
      <div class="v136-team-info"><span class="v136-wait" data-v136-wait="${index+2}">${escapeHtml(waitLabel(timing,index+2))}</span>${team.members.length<maxSize?`<span class="v136-open">${escapeHtml(openSpotsLabel(team.members.length,maxSize))}</span>`:''}</div>
      ${players}
    </section>`;
  }).join('');
}
function renderPreviousTeam() {
  $('kioskPreviousLabel').textContent='LAST TEAM CALLED';
  $('kioskPreviousTime').textContent=previousTeam?.completed_at ? 'Called at '+new Date(previousTeam.completed_at).toLocaleTimeString('en-US',{timeZone:'America/Denver',hour:'numeric',minute:'2-digit'}) : '';
  $('kioskPreviousTeamName').textContent=previousTeam?.team_name || 'No previous team';
  document.querySelector('.kiosk-previous-team')?.classList.toggle('is-on-court',Boolean(previousTeam));
  const people=Array.isArray(previousTeam?.roster) ? previousTeam.roster : [];
  $('kioskPreviousTeamPlayers').innerHTML = people.length
    ? people.map(person => `<span class="kiosk-previous-person">${escapeHtml(person.name)}${person.is_sub ? '<small class="kiosk-next-sub">SUB</small>' : ''}</span>`).join('')
    : (previousTeam ? 'No players were registered.' : 'No team has been called yet.');
}
function draw() {
  renderPreviousTeam();
  $('kioskMembersTitle').textContent = showPlayerPositions ? 'PLAYERS & PREFERRED POSITIONS' : 'PLAYERS';
  const first = waiting[0];
  const timing=kioskTiming();
  $('kioskTimingSummary').textContent=timingSummary(timing);
  renderFollowingTeams(timing);
  $('kioskFirstTiming').hidden=!first;
  $('kioskFirstOpen').textContent=first?openSpotsLabel(first.members.length,maxSize):'';
  $('kioskPlayerCount').classList.toggle('v136-incomplete',Boolean(first&&first.members.length<maxSize));
  refreshKioskTiming();
  if (!first) {
    lastAnnouncedQueueId=null;
    $('kioskTeamName').textContent = 'No teams waiting';
    $('kioskPlayerCount').textContent = '0 players';
    $('kioskRoster').innerHTML = '<div class="kiosk-empty">There are no teams in the queue yet.</div>';
    showActions();
    return;
  }
  $('kioskTeamName').textContent = first.name;
  if(lastAnnouncedQueueId !== first.id){
    if(lastAnnouncedQueueId !== null) $('kioskQueueAnnouncement').textContent='Now first in line: '+first.name;
    lastAnnouncedQueueId=first.id;
  }
  const count = first.members.length;
  $('kioskPlayerCount').textContent = `${count} / ${maxSize} players`;
  $('kioskRoster').innerHTML = count
    ? first.members.map(person => `<article class="kiosk-person${kioskSubLabel(person)?' kiosk-public-sub':''}"><div class="kiosk-name">${escapeHtml(person.name)}${kioskSubBadge(person,'kiosk-sub')}</div>${showPlayerPositions && person.preferred_position && person.preferred_position !== 'Flexible / Any' ? `<div class="kiosk-position">${escapeHtml(person.preferred_position)}</div>` : ''}</article>`).join('')
    : '<div class="kiosk-empty">This team does not have any players signed up yet.</div>';
  showActions();
}
function scheduleLoad(delay=350) {
  if (!db || document.hidden || reloadTimer) return;
  reloadTimer = setTimeout(() => {
    reloadTimer = null;
    lastReload = Date.now();
    void load();
  }, Math.max(delay, 1000-(Date.now()-lastReload), 0));
}
async function load() {
  if (!db || document.hidden) return;
  if (isLoading) { needsAnotherLoad = true; return; }
  isLoading = true;
  try {
    const results = await Promise.all([
      db.from('teams').select('id,name,status,queue_order,created_at').eq('status','waiting').order('queue_order'),
      db.from('players').select('id,team_id,name,preferred_position,created_at').order('created_at'),
      db.from('team_subs').select('id,team_id,name,preferred_position,source_player_id,created_at').order('created_at'),
      db.from('queue_settings').select('max_team_size,site_theme,show_player_positions,registration_closed,session_started_at,maintenance_paused,vb_rotation_revision_v135').eq('id',true).maybeSingle(),
      db.from('completed_teams').select('id,team_name,roster,completed_at').order('completed_at',{ascending:false}).order('id',{ascending:false}).limit(1),
      db.from('vb_last_sub_assignment').select('source_player_id,team_name,session_started_at'),
      db.from('completed_teams').select('id,completed_at').gte('completed_at',new Date(Date.now()-30*86400000).toISOString()).order('completed_at',{ascending:false}).order('id',{ascending:false}).limit(1000),
      db.rpc('vb_next_bell_state_v138')
    ]);
    for (const result of results.slice(0,5)) if (result.error) throw result.error;
    const [teamRows, playerRows, subRows, settings, history, retained, timingRows] = results;
    timingHistory=timingRows.error?null:timingRows.data;
    timingReadAt=timingRows.error?0:Date.now();
    const sessionStart=settings.data?.session_started_at || null;
    const teamNames=new Map((teamRows.data||[]).map(team=>[String(team.id),team.name]));
    const activeTargets=new Map();
    for(const sub of subRows.data||[]) {
      const name=teamNames.get(String(sub.team_id));
      if(sub.source_player_id==null || !name) continue;
      const id=String(sub.source_player_id);
      if(!activeTargets.has(id)) activeTargets.set(id,new Set());
      activeTargets.get(id).add(name);
    }
    const saved=new Map((retained.data||[]).filter(row=>row.session_started_at==null || sessionStart==null
      ? row.session_started_at==null && sessionStart==null
      : new Date(row.session_started_at).getTime()===new Date(sessionStart).getTime()).map(row=>[String(row.source_player_id),row.team_name]));
    if(retained.error) console.warn('Retained sub assignments unavailable:',retained.error.message);
    const members = new Map();
    for (const row of playerRows.data ?? []) {
      if (!members.has(row.team_id)) members.set(row.team_id, []);
      const id=String(row.id), active=activeTargets.get(id), last=saved.get(id);
      const subLabel=active?.size ? 'Subbing for '+[...active].join(', ') : last ? 'Last sub: '+last : '';
      members.get(row.team_id).push({...row,isSub:false,subLabel});
    }
    for (const row of subRows.data ?? []) {
      if (!members.has(row.team_id)) members.set(row.team_id, []);
      members.get(row.team_id).push({...row,isSub:true});
    }
    waiting = (teamRows.data ?? []).slice().sort((a,b)=>
      Number(a.queue_order)-Number(b.queue_order) ||
      String(a.created_at || '').localeCompare(String(b.created_at || '')) ||
      String(a.id).localeCompare(String(b.id))
    ).map(team=>({...team,members:members.get(team.id) || []}));
    sessionStartedAt = settings.data?.session_started_at || null;
    rotationRevision = settings.data?.vb_rotation_revision_v135 ?? null;
    previousTeam = (history.data || []).find(item=>sessionStartedAt && new Date(item.completed_at || 0)>=new Date(sessionStartedAt)) || null;
    hasHistory = Boolean(previousTeam);
    maxSize = Number(settings.data?.max_team_size) || 6;
    registrationClosed = settings.data?.registration_closed === true;
    kioskMaintenancePaused = settings.data?.maintenance_paused === true;
    syncKioskMaintenanceUI();
    updateKioskDayControls();
    showPlayerPositions = settings.data?.show_player_positions === true;
    document.documentElement.dataset.positions = showPlayerPositions ? 'visible' : 'hidden';
    $('kioskPositionMode').textContent = showPlayerPositions ? 'Positions shown' : 'Positions hidden';
    themeName = String(settings.data?.site_theme || 'default');
    document.documentElement.dataset.theme = themeName;
    nextBell.apply(results[7].data);
    draw();
    $('kioskUpdated').textContent = 'Updated ' + new Date().toLocaleTimeString([], {hour:'numeric',minute:'2-digit'});
    if (!busy) status('');
  } catch(error) {
    timingReadAt=0;
    // Never keep previously visible positions displayed if settings cannot be verified.
    showPlayerPositions = false;
    document.documentElement.dataset.positions = 'hidden';
    $('kioskPositionMode').textContent = 'Positions hidden (settings unavailable)';
    draw();
    status(`Couldn't refresh queue: ${error?.message || 'Connection error'}`, true);
    $('kioskUpdated').textContent = 'Refresh unsuccessful — will retry';
  } finally {
    isLoading = false;
    if (needsAnotherLoad) { needsAnotherLoad = false; scheduleLoad(0); }
  }
}
// V1.16: Guest Wi-Fi details use the same public Supabase record as the homepage.
let kioskWifiReturnFocus=null;
const kioskWifiOverlay=$('kioskWifiOverlay');
async function openKioskWifi(){
  kioskWifiReturnFocus=document.activeElement;
  kioskWifiOverlay.hidden=false;
  $('kioskWifiSsid').textContent='Loading…';
  $('kioskWifiPassword').value='';
  $('kioskWifiCopy').disabled=true;
  $('kioskWifiStatus').textContent='';
  $('kioskWifiClose').focus({preventScroll:true});
  if(!db){$('kioskWifiStatus').textContent='Database not connected.';return;}
  const {data,error}=await db.from('vb_wifi_details').select('ssid,password').eq('id',true).maybeSingle();
  if(kioskWifiOverlay.hidden)return;
  if(error){$('kioskWifiSsid').textContent='Unavailable';$('kioskWifiStatus').textContent=error.message;return;}
  $('kioskWifiSsid').textContent=data?.ssid||'Not configured yet';
  $('kioskWifiPassword').value=data?.password||'';
  $('kioskWifiCopy').disabled=!data?.password;
  $('kioskWifiStatus').textContent=!data?.ssid?'Ask an organizer to configure guest Wi-Fi.':data?.password?'Tap Copy password to paste it into Wi-Fi settings.':'No password required.';
}
function closeKioskWifi(){
  kioskWifiOverlay.hidden=true;
  (kioskWifiReturnFocus?.isConnected?kioskWifiReturnFocus:$('kioskOpenWifi')).focus({preventScroll:true});
  kioskWifiReturnFocus=null;
}
$('kioskOpenWifi').addEventListener('click',()=>void openKioskWifi());
$('kioskWifiClose').addEventListener('click',closeKioskWifi);
kioskWifiOverlay.addEventListener('click',event=>{if(event.target===kioskWifiOverlay)closeKioskWifi();});
$('kioskWifiCopy').addEventListener('click',async()=>{
  const field=$('kioskWifiPassword');if(!field.value)return;
  try{await navigator.clipboard.writeText(field.value);$('kioskWifiStatus').textContent='Password copied!';}
  catch(_){field.focus();field.select();field.setSelectionRange(0,field.value.length);$('kioskWifiStatus').textContent='Password selected. Use Copy from the selection menu.';}
});
// Keep keyboard focus inside whichever kiosk popup is visible. Restore focus on close.
document.addEventListener('keydown',event=>{
  const overlay=[kioskWifiOverlay,$('kioskPinOverlay'),$('kioskLoginOverlay')].find(el=>!el.hidden);
  if(!overlay)return;
  if(event.key==='Escape'){
    event.preventDefault();event.stopImmediatePropagation();
    if(overlay===kioskWifiOverlay)closeKioskWifi();
    else if(overlay.id==='kioskPinOverlay')closeKioskPin();
    else closeKioskLogin();
    return;
  }
  if(event.key!=='Tab')return;
  const list=[...overlay.querySelectorAll('a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),[tabindex="0"]')].filter(el=>el.getClientRects().length);
  if(!list.length){event.preventDefault();overlay.querySelector('[role="dialog"]')?.focus();return;}
  const first=list[0],last=list.at(-1);
  if(event.shiftKey &&(document.activeElement===first||!overlay.contains(document.activeElement))){event.preventDefault();event.stopImmediatePropagation();last.focus();}
  else if(!event.shiftKey&&(document.activeElement===last||!overlay.contains(document.activeElement))){event.preventDefault();event.stopImmediatePropagation();first.focus();}
},true);

// PIN is checked by a database function on each press; never stored locally.
const kioskPinOverlay=$('kioskPinOverlay');
let kioskPendingAction=null;
let kioskPendingSnapshot=null;
function kioskRotationSnapshot(){return {p_revision:rotationRevision,p_session:sessionStartedAt,p_next:waiting[0]?.id??null,p_last:previousTeam?.id!=null?String(previousTeam.id):null};}
let kioskPinReturnFocus=null;
function openKioskPin(which){
  kioskPinReturnFocus = which==='advance' ? $('kioskNext') : $('kioskPrevious');
  kioskPendingAction=which;
  kioskPendingSnapshot=kioskRotationSnapshot();
  $('kioskPinTitle').textContent=which==='advance'?'PIN required · Next Team':'PIN required · Previous Team';
  $('kioskPinStatus').textContent='';
  $('kioskPinInput').value='';
  kioskPinOverlay.hidden=false;
  $('kioskPinInput').focus({preventScroll:true});
}
function closeKioskPin(){
  kioskPinOverlay.hidden=true;
  $('kioskPinInput').value='';
  $('kioskPinStatus').textContent='';
  kioskPendingAction=null;
  kioskPendingSnapshot=null;
  const target=kioskPinReturnFocus; kioskPinReturnFocus=null;
  if(target?.isConnected)target.focus({preventScroll:true});
}
$('kioskPinClose').addEventListener('click',closeKioskPin);
kioskPinOverlay.addEventListener('click',event=>{if(event.target===kioskPinOverlay)closeKioskPin();});
$('kioskPinForm').addEventListener('submit',async event=>{
  event.preventDefault();
  const code=$('kioskPinInput').value;
  if(!/^\d{4}$/.test(code)){$('kioskPinStatus').textContent='Enter exactly four digits.';return;}
  const action=kioskPendingAction;
  if(!action || !kioskPendingSnapshot)return;
  const submit=$('kioskPinForm').querySelector('button[type=submit]');
  submit.disabled=true;
  try {await runKioskRotation(action,code,kioskPendingSnapshot);closeKioskPin();}
  catch(error){if(error.code==='stale_queue'){closeKioskPin();status(error.message,true);}else{$('kioskPinStatus').textContent=error?.message||'PIN or queue operation failed';$('kioskPinInput').select();}}
  finally {submit.disabled=false;}
});
async function rotate(which){
  if(!db||busy||kioskMaintenancePaused)return;
  if(which==='advance'&&!waiting.length)return;
  if(which==='undo'&&!hasHistory)return;
  if(!kioskAdmin){openKioskPin(which);return;}
  try {await runKioskRotation(which,null);} catch(_){}
}
async function runKioskRotation(which,code,snapshot=kioskRotationSnapshot()){
  if(!db||busy||kioskMaintenancePaused)return;
  busy=true;
  showActions();
  status(which==='advance'?'Moving to the next team…':'Restoring previous team…');
  try {
    const {data,error}=await db.rpc('vb_rotate_queue_v135',{p_direction:which==='advance'?'next':'previous',p_pin:kioskAdmin?null:code,...snapshot});
    if(error)throw error;
    if(!data?.ok){const e=new Error(data?.message||'The court-control PIN was rejected.');e.code=data?.code;throw e;}
    await load();
    status(which==='advance'?'Queue advanced.':'Previous team restored with its players.');
  }catch(error){
    if(error.code==='stale_queue')await load();
    status(`Could not ${which==='advance'?'advance':'undo'}: ${error?.message||'Unknown error'}`,true);
    throw error;
  }finally {busy=false;showActions();}
}
// The kiosk never grants admin access from the UI alone: Supabase checks
// admin_users, and the Next Team database function validates it again.
const kioskLoginOverlay = $('kioskLoginOverlay');
async function checkKioskAdmin() {
  kioskAdmin = false;
  if (db) {
    const sessionResult = await db.auth.getSession();
    const session = sessionResult.data?.session;
    if (session) {
      const result = await db.from('admin_users').select('user_id')
        .eq('user_id',session.user.id).maybeSingle();
      kioskAdmin = !result.error && Boolean(result.data);
    }
  }
  $('kioskAdminToggle').textContent = kioskAdmin ? '🔓 Admin · Sign out' : '🔒 Admin sign in';
  syncKioskMaintenanceUI();
  updateKioskDayControls();
  showActions();
}
function closeKioskLogin() {
  kioskLoginOverlay.hidden = true;
  $('kioskAdminToggle').focus({preventScroll:true});
}
$('kioskAdminToggle').addEventListener('click',async()=>{
  if (kioskAdmin) {
    if (!confirm('Sign out of admin access on this tablet?')) return;
    const result = await db.auth.signOut();
    if (result.error) {status(result.error.message,true);return;}
    kioskMaintenanceUnlocked=false;
    await checkKioskAdmin();
    status('Signed out. Players can use the shared PIN to control the queue.');
    return;
  }
  kioskLoginOverlay.hidden = false;
  $('kioskAdminEmail').focus({preventScroll:true});
});
$('kioskLoginClose').addEventListener('click',closeKioskLogin);
kioskLoginOverlay.addEventListener('click',event=>{
  if (event.target===kioskLoginOverlay) closeKioskLogin();
});
$('kioskLoginForm').addEventListener('submit',async event=>{
  event.preventDefault();
  if (!db) return;
  const submit = $('kioskLoginForm').querySelector('button[type="submit"]');
  submit.disabled=true;
  $('kioskLoginStatus').textContent='Signing in…';
  try {
    const result = await db.auth.signInWithPassword({
      email:$('kioskAdminEmail').value.trim(), password:$('kioskAdminPassword').value
    });
    if (result.error) throw result.error;
    await checkKioskAdmin();
    if (!kioskAdmin) throw new Error('This account is not listed in admin_users.');
    $('kioskAdminPassword').value='';
    if(kioskMaintenancePaused)kioskMaintenanceUnlocked=true;
    syncKioskMaintenanceUI();
    $('kioskLoginStatus').textContent='';
    closeKioskLogin();
    status('Admin connected. Next and Previous are available without a PIN.');
  } catch(error) {
    $('kioskLoginStatus').textContent=error.message||'Unable to sign in';
  } finally { submit.disabled=false; }
});
document.addEventListener('keydown',event=>{
  if (event.key==='Escape' && !kioskPinOverlay.hidden) {closeKioskPin();return;}
  if (event.key==='Escape' && !kioskLoginOverlay.hidden) closeKioskLogin();
});
if (db) {
  db.auth.onAuthStateChange(()=>setTimeout(()=>{void checkKioskAdmin();},0));
}
$('kioskMaintenanceAdminAccess').addEventListener('click',()=>{
  if(kioskAdmin){
    kioskMaintenanceUnlocked=true;
    syncKioskMaintenanceUI();
  } else {
    // Existing admin login dialog is above the red full-screen overlay.
    $('kioskAdminToggle').click();
  }
});
document.addEventListener('keydown',event=>{
  if(event.key!=='Tab'||$('kioskMaintenanceOverlay').classList.contains('hidden')||!$('kioskLoginOverlay').hidden)return;
  event.preventDefault();
  $('kioskMaintenanceAdminAccess').focus({preventScroll:true});
},true);
$('kioskMaintenanceReopen').addEventListener('click',()=>{
  kioskMaintenanceUnlocked=false;
  syncKioskMaintenanceUI();
});
$('kioskMaintenanceToggle').addEventListener('click',async()=>{
  if(!db||!kioskAdmin||busy)return;
  const next=!kioskMaintenancePaused;
  if(next&&!confirm('Pause all visitor queue changes? Both screens will display ADMIN WORK IN PROGRESS.'))return;
  busy=true;
  showActions();
  try{
    const {error}=await db.rpc('vb_admin_set_maintenance_paused',{p_paused:next});
    if(error)throw error;
    kioskMaintenanceUnlocked=next;
    await load();
    status(next?'Queue paused for admin work.':'Queue resumed.');
  }catch(error){status('Could not change maintenance mode: '+(error?.message||'Unknown error'),true);}
  finally{busy=false;showActions();}
});
$('kioskResumeDay').addEventListener('click',async()=>{
  if(!db || !kioskAdmin || !registrationClosed || busy) return;
  if(!confirm('Reopen player and substitute signup for the SAME day? Existing teams and History will remain unchanged.')) return;
  busy=true; showActions();
  status('Reopening registration…');
  try {
    const {error}=await db.rpc('vb_resume_day');
    if(error) throw error;
    await load();
    status('Registration reopened. Queue and History preserved.');
  } catch(error) {
    status('Could not resume day: '+(error?.message||'Unknown error'),true);
  } finally {busy=false;showActions();}
});
$('kioskNext').addEventListener('click',()=>void rotate('advance'));
$('kioskPrevious').addEventListener('click',()=>void rotate('undo'));

// Browsers only permit fullscreen following a tap. On unsupported devices,
// including many iPhone Safari versions, this button is hidden.
const fullscreenButton = $('fullscreenBtn');
if (document.fullscreenEnabled && document.documentElement.requestFullscreen) {
  fullscreenButton.hidden = false;
  const updateFullscreen = () => {
    fullscreenButton.textContent = document.fullscreenElement ? '↙ Exit fullscreen' : '⛶ Fullscreen';
  };
  fullscreenButton.addEventListener('click',async()=>{
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch(error) {
      status('Fullscreen is unavailable in this browser. Try browser fullscreen or add to Home Screen.',true);
    }
  });
  document.addEventListener('fullscreenchange',updateFullscreen);
}

function scheduleRetry() {
  if (retryTimer || document.hidden || !navigator.onLine) return;
  retryTimer = setTimeout(()=>{retryTimer=null; if (!isLive) void reconnect();},15_000);
}
function subscribe() {
  if (!db || channel || document.hidden || !navigator.onLine) return;
  connection('connecting');
  const nextChannel = db.channel(TOPIC,{config:{private:false}});
  channel = nextChannel;
  nextChannel.on('broadcast',{event:'queue_changed'},()=>scheduleLoad(400));
  nextChannel.subscribe(state=>{
    if (channel!==nextChannel) return;
    if (state==='SUBSCRIBED') {
      isLive=true;
      if (retryTimer) clearTimeout(retryTimer);
      retryTimer=null;
      connection('live');
      scheduleLoad(0);
    } else if (['CHANNEL_ERROR','TIMED_OUT','CLOSED'].includes(state)) {
      isLive=false;
      connection(navigator.onLine?'fallback':'offline');
      scheduleRetry();
    }
  });
}
async function unsubscribe() {
  const prior = channel;
  channel=null;
  isLive=false;
  if (retryTimer) clearTimeout(retryTimer);
  retryTimer=null;
  if (prior) try { await db.removeChannel(prior); } catch (_) {}
}
async function reconnect() {
  await unsubscribe();
  if (!document.hidden && navigator.onLine) subscribe();
}

const nextBell=createNextBell(db,{snapshot:()=>{const {p_last,...expected}=kioskRotationSnapshot();return expected;},blocked:()=>busy||kioskMaintenancePaused||!timingReadAt||Date.now()-timingReadAt>120000,refresh:()=>scheduleLoad(0),notify:(text,error)=>{const el=$('nextBellStatus');el.textContent=text;el.dataset.error=String(error);}});
$('kioskBellHost').outerHTML=bellMarkup;nextBell.paint();
if (!db) {
  status('Database not connected. Check your existing config.js file.',true);
  $('kioskTeamName').textContent = 'Connection needed';
  $('kioskRoster').innerHTML = '<div class="kiosk-empty">The kiosk requires the same Supabase configuration as the homepage.</div>';
  connection('offline');
} else {
  await checkKioskAdmin();
  await load();
  subscribe();
  setInterval(()=>{if(!document.hidden)refreshKioskTiming();},15000);
  setInterval(()=>{
    if (document.hidden) return;
    scheduleLoad(0);
    if (!isLive && navigator.onLine && !retryTimer) void reconnect();
  },FALLBACK_MS);
  document.addEventListener('visibilitychange',()=>{
    if (document.hidden) {
      if (reloadTimer) clearTimeout(reloadTimer);
      reloadTimer=null;
      connection('paused');
      void unsubscribe();
    } else {
      subscribe();
      scheduleLoad(0);
    }
  });
  window.addEventListener('online',()=>{void reconnect();scheduleLoad(0);});
  window.addEventListener('offline',()=>connection('offline'));
  window.addEventListener('pageshow',event=>{if (event.persisted && !document.hidden){subscribe();scheduleLoad(0);}});
}
