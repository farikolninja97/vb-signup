import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';
import { createNextBell, bellMarkup } from './next-bell.js?v=V1.38';

import { queueTiming, waitLabel, timingSummary, openSpotsLabel } from './queue-timing.js?v=V1.36';

const $ = id => document.getElementById(id);
const safe = value => String(value ?? '').replace(/[&<>"']/g, c => ({
  '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
}[c]));
const positions = [
  'Setter','Outside Hitter','Opposite / Right Side','Middle Blocker',
  'Libero','Defensive Specialist','Flexible / Any'
];
const configured = SUPABASE_URL.startsWith('https://') &&
  !SUPABASE_URL.includes('YOUR_') && !SUPABASE_URL.endsWith('/rest/v1/') &&
  SUPABASE_ANON_KEY.length > 20 && !SUPABASE_ANON_KEY.includes('YOUR_');
const db = configured ? createClient(SUPABASE_URL,SUPABASE_ANON_KEY) : null;

let courts = [], teams = [], players = [], subs = [], completed = [], maxTeamSize = 6;
let registrationClosed = false;
let subRestrictionsDisabled = false;
let ruleOverrides={similar:false,browser:false,sub_distance:false,sub_registered:false};
let rulesReady=false;
let sessionStartedAt = null;
let rotationRevision = null;
let timingReadAt=0;
function publicTiming(){return queueTiming(completed,sessionStartedAt,Date.now(),{paused:maintenancePaused,fresh:timingReadAt>0&&Date.now()-timingReadAt<120000&&navigator.onLine});}
function refreshPublicTiming(){
  const model=publicTiming();
  const summary=$('v136TimingSummary');if(summary)summary.textContent=timingSummary(model);
  document.querySelectorAll('[data-v136-wait]').forEach(el=>{el.textContent=waitLabel(model,Number(el.dataset.v136Wait));});
}
let blockedPeople = [];
// These are pseudonymous browser-registration hash prefixes, NOT hardware IDs.
// Never fetched or displayed in the public queue. The local toggle starts OFF.
let adminDeviceCodes = new Map();
let adminSignupGroups = new Map(); // Admin-only per-submission grouping; NOT identity proof.
let adminDeviceBlocks = [];
let showAdminDeviceCodes = false;
const expandedHistoryDays = new Set();
let selectedAttendanceDay = null; // null follows today's date in Colorado
const DEVICE_ID_KEY = 'vb-device-id-v114';
function getDeviceId() {
  try {
    let value=localStorage.getItem(DEVICE_ID_KEY);
    if (!value) { value=privateToken();localStorage.setItem(DEVICE_ID_KEY,value); }
    return value;
  } catch (_) { throw new Error('Enable browser storage to register players.'); }
}
const DAY_FORMAT = new Intl.DateTimeFormat('en-US',{timeZone:'America/Denver',year:'numeric',month:'2-digit',day:'2-digit'});
const DAY_LABEL = new Intl.DateTimeFormat('en-US',{timeZone:'America/Denver',weekday:'long',month:'long',day:'numeric',year:'numeric'});
function historyDayKey(date) { const pieces=DAY_FORMAT.formatToParts(new Date(date));const obj=Object.fromEntries(pieces.map(p=>[p.type,p.value]));return `${obj.year}-${obj.month}-${obj.day}`; }
function currentSessionHistory() {return completed.filter(item=>sessionStartedAt && new Date(item.completed_at)>=new Date(sessionStartedAt));}
function openingTeamCount(){return currentSessionHistory().length;}

// Shared admin display preference; new signups do not collect preferred positions.
let showPlayerPositions = true;
// Signup ownership tokens are random secrets local to this browser. They never
// appear in public team data or the URL. Server stores only token hashes.
const OWNED_PLAYERS_KEY = 'vb-my-signups-v102';
const OWNED_SUBS_KEY = 'vb-my-subs-v102';
function readOwned(key) {
  try { const value = JSON.parse(localStorage.getItem(key) || '{}');
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  } catch (_) { return {}; }
}
const ownedPlayers = readOwned(OWNED_PLAYERS_KEY);
const ownedSubs = readOwned(OWNED_SUBS_KEY);
function storeOwned(key,records) {
  try { localStorage.setItem(key,JSON.stringify(records)); return true; }
  catch (_) { return false; }
}
function privateToken() {
  if (!crypto?.randomUUID) throw new Error('This browser cannot create a secure private signup token. Use HTTPS and an up-to-date browser.');
  return crypto.randomUUID();
}
let subDraft = {open:false,playerId:'',teamId:null};
let selfLeaving = false;
const subPreferenceBusy=new Set();
const THEME_NAMES = ['default','halloween','christmas','thanksgiving','valentines','stpatricks','fourthofjuly','cosvolleyball'];
let siteTheme = 'default';
let themePreviewPending = false;
let savedSiteTheme = 'default';
function applyTheme(name) {
  siteTheme = THEME_NAMES.includes(name) ? name : 'default';
  document.documentElement.dataset.theme = siteTheme;
  const seasonal = {
    default: {ball:'🏐', decorations:[]},
    halloween: {ball:'🎃', decorations:['🕸️','🦇','🕷️','👻']},
    christmas: {ball:'🎄', decorations:['❄️','🎁','🔔','✨']},
    thanksgiving: {ball:'🍁', decorations:['🍂','🦃','🌾','🍁']},
    valentines: {ball:'💗', decorations:['💕','💘','🌹','💞']},
    stpatricks: {ball:'☘️', decorations:['🍀','🌈','🪙','☘️']},
    fourthofjuly: {ball:'⭐', decorations:['🇺🇸','🎆','⭐','🎇']},
    cosvolleyball: {ball:'🏐', decorations:[]}
  };
  const ornament = seasonal[siteTheme] || seasonal.default;
  const ball = document.getElementById('themeBall');
  if (ball) ball.textContent = ornament.ball;
  const decor = document.getElementById('holidayDecor');
  if (decor) {
    decor.replaceChildren();
    ornament.decorations.forEach((emoji, index) => {
      const span = document.createElement('span');
      span.className = 'holiday-ornament ornament-' + (index + 1);
      span.textContent = emoji;
      decor.append(span);
    });
  }
  const option = $('siteTheme');
  if (option && document.activeElement !== option) option.value = siteTheme;
  // The COS theme shares the official site's visual assets without changing any other theme.
  let brandIcon = document.querySelector('link[data-cos-brand-icon]');
  if (siteTheme === 'cosvolleyball') {
    if (!brandIcon) {
      brandIcon = document.createElement('link');
      brandIcon.rel = 'icon';
      brandIcon.setAttribute('data-cos-brand-icon', '');
      document.head.appendChild(brandIcon);
    }
    brandIcon.type = 'image/png';
    brandIcon.href = 'https://cosvolleyball.github.io/favicon-32.png';
  } else if (brandIcon) {
    brandIcon.remove();
  }
  let appleIcon = document.querySelector('link[data-cos-apple-icon]');
  if (siteTheme === 'cosvolleyball') {
    if (!appleIcon) {
      appleIcon = document.createElement('link');
      appleIcon.rel = 'apple-touch-icon';
      appleIcon.setAttribute('data-cos-apple-icon', '');
      document.head.appendChild(appleIcon);
    }
    appleIcon.href = 'https://cosvolleyball.github.io/apple-touch-icon.png';
  } else if (appleIcon) {
    appleIcon.remove();
  }
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim() || '#101827';
}
applyTheme('default');
let admin = false, loading = false, saving = false, publicRotating = false;
let maintenancePaused = false;
let maintenanceAdminUnlocked = false;
let maintenanceLoginOpen = false;
function syncMaintenanceUI() {
  if (!maintenancePaused || !admin) maintenanceAdminUnlocked=false;
  const displayOverlay=maintenancePaused && !(admin && maintenanceAdminUnlocked);
  $('maintenanceOverlay').classList.toggle('hidden',!displayOverlay);
  $('maintenanceLoginForm').classList.toggle('hidden',!displayOverlay || !maintenanceLoginOpen || admin);
  $('maintenanceAdminBanner').classList.toggle('hidden',!maintenancePaused || !admin || !maintenanceAdminUnlocked);
  $('maintenancePauseBtn').classList.toggle('hidden',!admin || maintenancePaused);
  $('maintenanceResumeBtn').classList.toggle('hidden',!admin || !maintenancePaused);
  $('maintenanceHeaderToggle').classList.toggle('hidden',!admin);
  $('maintenanceHeaderToggle').textContent=maintenancePaused?'▶ Resume Queue':'⛔ Pause Queue';
  $('maintenanceAdminStatus').textContent=maintenancePaused ? '⛔ Paused: visitor changes blocked at the database.' : '● Queue active';
  $('maintenanceAdminAccess').textContent=admin ? '⚙ Open admin controls (keep queue paused)' : '🔒 Admin sign in';
  document.documentElement.classList.toggle('maintenance-locked',displayOverlay);
  if (displayOverlay && document.activeElement && !$('maintenanceOverlay').contains(document.activeElement)) {
    $('maintenanceAdminAccess').focus({preventScroll:true});
  }
}
// Queue display preference lasts through live refreshes on the current page.
let showAllFollowingTeams = false;
let latestRead = 0;
// Supabase Database Broadcast: the database emits a tiny public invalidation event.
// No names, rosters, or admin information are sent in these messages.
const REALTIME_TOPIC = 'vb:intermediate-queue:v1';
const BACKUP_REFRESH_MS = 60_000;
let realtimeChannel = null;
let realtimeConnected = false;
let realtimeRefreshTimer = null;
let lastRealtimeReloadAt = 0;
let realtimeRetryTimer = null;
let refreshQueuedDuringLoad = false;

function connectionStatus(kind) {
  const badge = $('connectionStatus');
  if (!badge) return;
  const labels = {
    live: '● Live updates',
    connecting: '◌ Connecting…',
    fallback: '◌ Backup refresh · 60s',
    paused: '◌ Paused in background',
    offline: '○ Offline'
  };
  badge.textContent = labels[kind] || labels.fallback;
  badge.dataset.state = kind;
}
function scheduleRefresh(delay = 350) {
  if (!db || document.hidden) return;
  // First event schedules one read; more events while pending are coalesced.
  // Throttle bursts to avoid an open public channel forcing excessive reads.
  if (realtimeRefreshTimer) return;
  const throttleMs = Math.max(0, 1000 - (Date.now() - lastRealtimeReloadAt));
  realtimeRefreshTimer = setTimeout(() => {
    realtimeRefreshTimer = null;
    lastRealtimeReloadAt = Date.now();
    void load();
  }, Math.max(delay, throttleMs));
}
function scheduleRealtimeRetry() {
  if (realtimeRetryTimer || document.hidden || !navigator.onLine) return;
  realtimeRetryTimer = setTimeout(() => {
    realtimeRetryTimer = null;
    if (!realtimeConnected && !document.hidden) void reconnectRealtime();
  }, 15_000);
}
function startRealtime() {
  if (!db || document.hidden || realtimeChannel) return;
  connectionStatus('connecting');
  const channel = db.channel(REALTIME_TOPIC, {config:{private:false}});
  realtimeChannel = channel;
  channel.on('broadcast', {event:'queue_changed'}, () => scheduleRefresh(400));
  channel.subscribe(status => {
    // Ignore callbacks belonging to a channel we deliberately closed.
    if (realtimeChannel !== channel) return;
    if (status === 'SUBSCRIBED') {
      realtimeConnected = true;
      clearTimeout(realtimeRetryTimer);
      realtimeRetryTimer = null;
      connectionStatus('live');
      // Catch a change that happened during the connection handshake.
      scheduleRefresh(0);
    } else if (['CHANNEL_ERROR','TIMED_OUT','CLOSED'].includes(status)) {
      realtimeConnected = false;
      connectionStatus(navigator.onLine ? 'fallback' : 'offline');
      scheduleRealtimeRetry();
    }
  });
}
async function stopRealtime() {
  const old = realtimeChannel;
  realtimeChannel = null;
  realtimeConnected = false;
  clearTimeout(realtimeRetryTimer);
  realtimeRetryTimer = null;
  if (old) {
    try { await db.removeChannel(old); }
    catch (err) { console.warn('Realtime channel cleanup:', err); }
  }
}
async function reconnectRealtime() {
  await stopRealtime();
  if (!document.hidden && navigator.onLine) startRealtime();
}

const FOLLOW_KEY = 'vb-follow-team-v1';
const notifiedTeams = new Set();
const NOTIFICATIONS_KEY = 'vb-notifications-enabled-v1';
// Previously popups were enabled automatically; retain that behavior for existing visitors.
let notificationsEnabled = true;
try { notificationsEnabled = localStorage.getItem(NOTIFICATIONS_KEY) !== '0'; } catch (_) {}
function updateNotificationButtons() {
  $('enableNotifications').classList.toggle('hidden', notificationsEnabled);
  $('disableNotifications').classList.toggle('hidden', !notificationsEnabled);
  $('enableNotifications').setAttribute('aria-pressed', String(notificationsEnabled));
  $('disableNotifications').setAttribute('aria-pressed', String(!notificationsEnabled));
}
let followedTeam = '';
try { followedTeam = localStorage.getItem(FOLLOW_KEY) || ''; } catch (_) {}
function setFollow(id) {
  followedTeam = id;
  notifiedTeams.clear();
  try { if (id) localStorage.setItem(FOLLOW_KEY,id); else localStorage.removeItem(FOLLOW_KEY); } catch (_) {}
  $('followStatus').textContent = id ? 'Watching this team. A popup will appear when it reaches the front.' : 'Choose a team to receive a first-in-line alert.';
}
function checkFollowAlert(waiting) {
  const team = waiting[0];
  if (!team || team.id !== followedTeam || notifiedTeams.has(team.id)) return;
  notifiedTeams.add(team.id);
  $('teamAlertTitle').textContent = `${team.name} is next!`;
  $('teamAlertDescription').textContent = `${team.name} is first in line for the next available court.`;
  if (notificationsEnabled) $('teamAlertBackdrop').classList.remove('hidden');
  ringForNextTeam();
  if (notificationsEnabled && 'Notification' in window && Notification.permission === 'granted') {
    try { new Notification('Your volleyball team is next!', {body:`${team.name} is first in line.`}); } catch (_) {}
  }
}

// Ringtone is an opt-in page sound. A user tap unlocks Web Audio (required on mobile).
const RINGTONE_KEY = 'vb-ringtone-enabled-v1';
let ringtoneEnabled = false;
let ringtoneContext = null;
let activeRingNotes = [];
let ringGeneration = 0;
function stopRingtone() {
  ringGeneration++;
  for (const note of activeRingNotes) { try { note.stop(); } catch (_) {} }
  activeRingNotes = [];
}
function updateRingtoneButton() {
  const el = $('enableRingtone');
  el.classList.toggle('hidden', ringtoneEnabled);
  $('disableRingtone').classList.toggle('hidden', !ringtoneEnabled);
  el.setAttribute('aria-pressed',String(ringtoneEnabled));
  $('disableRingtone').setAttribute('aria-pressed',String(!ringtoneEnabled));
}
async function startAudio() {
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) throw new Error('Ringtone audio is not supported by this browser.');
  ringtoneContext ||= new AudioContextClass();
  if (ringtoneContext.state === 'suspended') await ringtoneContext.resume();
}
function ringForNextTeam() {
  if (!ringtoneEnabled || !ringtoneContext || ringtoneContext.state !== 'running') return;
  stopRingtone();
  const baseTime = ringtoneContext.currentTime + 0.03;
  // Three short, pleasant two-tone alerts, <3 seconds total.
  for (let i = 0; i < 3; i++) {
    for (const [offset,freq] of [[0,660],[0.19,880]]) {
      const osc = ringtoneContext.createOscillator();
      const volume = ringtoneContext.createGain();
      const start = baseTime + i * 0.73 + offset;
      osc.type = 'sine'; osc.frequency.value = freq;
      volume.gain.setValueAtTime(0.0001,start);
      volume.gain.exponentialRampToValueAtTime(0.13,start+0.025);
      volume.gain.exponentialRampToValueAtTime(0.0001,start+0.17);
      osc.connect(volume); volume.connect(ringtoneContext.destination);
      osc.start(start); osc.stop(start+0.18);
      activeRingNotes.push(osc);
    }
  }
}
$('enableRingtone').addEventListener('click',async () => {
  try {
    await startAudio();
    ringtoneEnabled = true;
    try { localStorage.setItem(RINGTONE_KEY,'1'); } catch (_) {}
    $('followStatus').textContent = 'Ringtone enabled. Keep this page open for sound alerts.';
    ringForNextTeam(); // User-initiated audio preview.
  } catch (error) { $('followStatus').textContent = error.message; }
  updateRingtoneButton();
});
$('disableRingtone').addEventListener('click', () => {
  ringtoneEnabled = false;
  stopRingtone();
  try { localStorage.setItem(RINGTONE_KEY,'0'); } catch (_) {}
  $('followStatus').textContent = 'Ringtone disabled on this device.';
  updateRingtoneButton();
});
// Remember preference, but enable sound only after a fresh tap in each page session.
updateRingtoneButton();

const pendingDestinations = new Map();
const pendingLivePlayerDestinations = new Map();
const pendingLiveTeamCourts = new Map();
const sortTeams = values => [...values].sort((a,b) =>
  Number(a.queue_order) - Number(b.queue_order) ||
  a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id));
const sortCourts = values => [...values].sort((a,b) =>
  a.sort_order - b.sort_order || a.name.localeCompare(b.name));
const roster = team => players.filter(player => player.team_id === team.id);
const teamSubs = team => subs.filter(sub => sub.team_id === team.id);
const teamCount = team => roster(team).length + teamSubs(team).length;
// V1.27: public substitute status is keyed by the original signup ID, never a name.
let lastSubAssignments = new Map();
function publicSubLabel(player) {
  const targets = [...new Set(subs.filter(sub=>String(sub.source_player_id)===String(player.id))
    .map(sub=>teamById(sub.team_id)).filter(team=>team && team.status!=='done').map(team=>team.name))];
  if(targets.length) return 'Subbing for '+targets.join(', ');
  const last=lastSubAssignments.get(String(player.id));
  return last ? 'Last sub: '+last.team_name : '';
}
function publicRosterChip(player,renderName=playerHtml) {
  const label=publicSubLabel(player);
  return `<span class="roster-chip${label?' sub-roster-chip':''}">${renderName(player)}${label?` <span class="sub-tag public-sub-target" title="Player may still be on court">${safe(label)}</span>`:''}</span>`;
}
function subAssignmentMap(rows,sessionStart) {
  return new Map((rows||[]).filter(row=>row.session_started_at==null || sessionStart==null
    ? row.session_started_at==null && sessionStart==null
    : new Date(row.session_started_at).getTime()===new Date(sessionStart).getTime()
  ).map(row=>[String(row.source_player_id),row]));
}
const formattedTeamRoster = team => [
  ...roster(team).map(player=>publicRosterChip(player)),
  ...teamSubs(team).map(item=>`<span class="directory-sub-name">${playerHtml(item)} <span class="sub-tag">SUB</span></span>`)
].join(' · ');
function myTeamRank(player,waiting) {
  return waiting.findIndex(team=>team.id===player.team_id)+1;
}
const teamById = id => teams.find(team => team.id === id);
const courtById = id => courts.find(court => court.id === id);

function message(id, text, error = false) {
  const target = $(id);
  target.textContent = text;
  target.classList.toggle('error',error);
}
// V1.25: Public signup failures must never expose SQL/editor or permission diagnostics.
// The maintenance message is also emitted by the database with SQLSTATE P0001,
// which older cached website versions display verbatim rather than misdiagnosing
// as a permissions problem.
const PUBLIC_MAINTENANCE_MESSAGE='Admin Work in process. Contact admin for more information.';
// V1.31: use the explicit browser-restriction reason, not name similarity.
const BROWSER_APPROVAL_TITLE='⛔ AUTOMATED SYSTEM — REGISTRATION RESTRICTED';
const BROWSER_APPROVAL_MESSAGE='The signup enforcement system has restricted registration from this device.';
const BROWSER_APPROVAL_PENDING='Your request has been submitted for admin approval. The restriction remains in effect; speak with an admin to request removal. No spot is reserved until approved. Check My Signups for the decision.';
function publicSignupFailure(error) {
  const detail=String(error?.message || '').trim();
  const code=String(error?.code || '');
  if (maintenancePaused || /admin work in progress|admin work in process|queue (?:is )?paused|maintenance.paused|maintenance mode/i.test(detail))
    return PUBLIC_MAINTENANCE_MESSAGE;
  if (/already has a pending approval request/i.test(detail)) return 'That name already has a pending approval request. Check My Signups on the original browser or talk to an admin.';
  if (code==='23505' || /already registered|already exists|duplicate player name|duplicate.*name|name.*already taken/i.test(detail))
    return 'That name is already registered. Check the team list or use the correct name.';
  if (/not enough (?:spots|room)|team (?:is )?full|team.*capacity|spots? (?:left|available)|maximum team size|roster.*full/i.test(detail))
    return 'That team is full or does not have enough spaces. Choose a different team.';
  if (/\b(?:blocked|banned)\b/i.test(detail))
    return 'This registration is blocked. Contact an admin for more information.';
  if (/registration.*closed|signups.*closed|registrations.*ended|registration.*ended|day.*ended|session.*closed/i.test(detail))
    return 'Registration is closed for today. Contact an admin for more information.';
  if (code==='42501' || /^PGRST/i.test(code) || /permission denied|sql|database|migration|schema|function public\.|supabase|invalid rpc|column .*does not exist|violates row.level security/i.test(detail))
    return 'Registration is temporarily unavailable. Contact an admin for more information.';
  // Local input-validation messages contain helpful instructions without internals.
  return detail || 'Registration could not be completed. Contact an admin for more information.';
}
function displaySignupFailure(error) {
  const reason=publicSignupFailure(error);
  message('signupStatus',reason,true);
  showSignupToast('error','Registration failed',reason);
}
function explain(error) {
  const detail = error?.message || 'Unknown database error';
  if (error?.code === '42501' && /blocked|closed|organizer|session/i.test(detail)) return detail;
  if (error?.code === '42501' || /permission denied/i.test(detail)) {
    return 'Permission denied. Run fix_existing_database.sql in Supabase SQL Editor, then sign out and back in. Details: ' + detail;
  }
  if (error?.code === '23505' && /players_name_unique_normalized|team_subs_name_normalized_unique|duplicate player name/i.test(detail)) return 'That name is already registered. Please use a different name.';
  if (error?.code === '23505') return 'A record with that name already exists. ' + detail;
  if(error?.code === 'PGRST202' && /vb_rotate_queue_v135/i.test(detail)) return 'V1.35 database update is missing. Ask an admin to install it, then refresh.';
  if (error?.code === 'PGRST202' || /Could not find the function public\.(signup_players_batch_owned|join_first_team_as_sub)/i.test(detail)) return 'Required database migration is missing. Run the V1.13 and V1.14 Supabase TXT migrations in order, then refresh. Details: ' + detail;
  if (error?.code === 'PGRST116') return 'The operation did not match a record. Refresh the page and try again.';
  return detail;
}
function button(label,action,id,kind='secondary',disabled=false) {
  return `<button type="button" class="${kind} small" data-action="${action}" data-id="${safe(id)}" ${disabled?'disabled':''}>${safe(label)}</button>`;
}
function playerHtml(player) {
  return `${safe(player.name)}${showPlayerPositions && player.preferred_position && player.preferred_position !== 'Flexible / Any' ? ` <span class="hint">(${safe(player.preferred_position)})</span>` : ''}`;
}
// V1.22: use the same conservative comparison as Players Today. Show the
// asterisk only to admins on the ACTIVE live lineup, not on public profiles.
let liveDuplicateHints = new Map();
function refreshLiveDuplicateHints() {
  liveDuplicateHints = new Map();
  if(!admin) return;
  const people=attendanceForDay(historyDayKey(new Date()));
  const flags=attendanceNameFlags(people);
  people.forEach((person,i)=>{
    // Keep accented and unaccented spellings distinct here: otherwise the
    // normalized keys of Jose / José overwrite one another's comparison hint.
    if(flags[i]?.type==='duplicate') liveDuplicateHints.set(String(person.name).trim().replace(/\s+/g,' ').toLocaleLowerCase('en-US'),flags[i].similar);
  });
}
function liveDuplicateStar(name) {
  if(!admin) return '';
  const similar=liveDuplicateHints.get(String(name).trim().replace(/\s+/g,' ').toLocaleLowerCase('en-US'));
  if(!similar?.length) return '';
  const hint='Possible duplicate name. Similar to: '+similar.join(', ')+'. Check manually; this is not proof.';
  return ` <span class="live-duplicate-star" title="${safe(hint)}" aria-label="${safe(hint)}" tabindex="0">*</span>`;
}
function lineupPlayerHtml(person) { return playerHtml(person)+liveDuplicateStar(person.name); }
function adminSignupGroupFor(id) { return adminSignupGroups.get(id) || null; }
function adminGroupBadge(id) {
  const group=adminSignupGroupFor(id);
  return group && group.size>1 ? ` <span class="live-batch-badge" title="People entered in one browser submission, not verified registration owner">Group of ${group.size}</span>` : '';
}
function liveSignupGroupSummary(members) {
  if(!admin) return '';
  const unique=new Map();
  for(const person of members) {
    const group=adminSignupGroupFor(person.id);
    if(group && group.size>1 && !unique.has(group.code)) unique.set(group.code,group);
  }
  if(!unique.size) return '';
  return `<div class="live-signup-groups" aria-label="Multiple-player registration groups">
    <strong>Registered together (admin only)</strong>
    ${[...unique.values()].map(group=>`<div class="live-signup-group">
      <span class="live-signup-group-count">${group.size} names</span>
      <span>${group.names.map(safe).join(' · ')}</span>
      <small>One submission from the same browser${showAdminDeviceCodes?' · Browser '+safe(group.browser):''} · This does not reveal who held the phone</small>
    </div>`).join('')}
  </div>`;
}
// A browser may register multiple players across separate submissions, and
// many people may share one phone. Provide the count without claiming identity.
function liveSameBrowserSummary(members) {
  if(!admin) return '';
  // A group of people submitted together necessarily shares a browser.
  // Show the shared-browser summary ONLY when that browser has registrations
  // from at least TWO separate submissions, not as a duplicate of the group.
  const browsers=new Map();
  for(const person of members) {
    const submission=adminSignupGroupFor(person.id);
    if(!submission?.browser || !submission.code) continue;
    if(!browsers.has(submission.browser)) browsers.set(submission.browser,{names:[],submissions:new Set()});
    const entry=browsers.get(submission.browser);
    entry.names.push(person.name);
    entry.submissions.add(submission.code);
  }
  const shared=[...browsers].filter(([,entry])=>entry.names.length>1 && entry.submissions.size>1);
  if(!shared.length) return '';
  return `<div class="live-signup-groups live-shared-browser-groups" aria-label="Separate registrations from the same browser">
    <strong>Separate signups from one browser (admin only)</strong>
    ${shared.map(([code,entry])=>`<div class="live-signup-group">
      <span class="live-signup-group-count">${entry.names.length} names</span>
      <span>${entry.names.map(safe).join(' · ')}</span>
      <small>${entry.submissions.size} separate submissions${showAdminDeviceCodes?' · Browser '+safe(code):''}. A shared phone does not identify who entered the names.</small>
    </div>`).join('')}
  </div>`;
}
function teamTitle(team) {
  const count = teamCount(team);
  return `${safe(team.name)} <span class="hint">(${count}/${maxTeamSize}${count>=maxTeamSize?' · FULL':''})</span>`;
}
// Eligibility is based on active roster membership, not device ownership.
function eligibleRosterSub(player,waiting,opening,unrestricted) {
  const rank=myTeamRank(player,waiting);
  return (player.allow_sub_nominations_v141!==false || !!ownedPlayers[player.id]) &&
    rank!==1 && (unrestricted || ((opening || ruleOverrides.sub_distance) ? rank>1 : rank>3)) &&
    !subs.some(sub=>sub.source_player_id===player.id || normalizedPlayerName(sub.name)===normalizedPlayerName(player.name));
}
function subFormHtml(team) {
  const count = teamCount(team);
  if (registrationClosed) return '<p class="sub-full">Substitute registration is closed for today.</p>';
  if (count >= maxTeamSize) return '<p class="sub-full">This team is full. No subs needed.</p>';
  if (subDraft.teamId !== team.id) subDraft = {open:false,playerId:'',teamId:team.id};
  const opening = openingTeamCount() < 4;
  const unrestricted = subRestrictionsDisabled;
  const waiting = sortTeams(teams.filter(item => item.status === 'waiting'));
  const eligible = players.filter(player => eligibleRosterSub(player,waiting,opening,unrestricted));
  const reviewable=players.filter(player=>!eligible.includes(player) && [2,3].includes(myTeamRank(player,waiting)) && (player.allow_sub_nominations_v141!==false || !!ownedPlayers[player.id]) && !subs.some(sub=>sub.source_player_id===player.id || normalizedPlayerName(sub.name)===normalizedPlayerName(player.name)));
  const selectable=[...eligible,...reviewable];
  const choices = selectable.map(player=>`<option value="${safe(player.id)}" ${player.id===subDraft.playerId?'selected':''}>${safe(player.name)} · ${safe(teamById(player.team_id)?.name || 'Team')}${reviewable.includes(player)?' · Admin exception needed':''}</option>`).join('');
  const anyNew = true;
  const validChoices = selectable.map(p=>p.id);
  if (anyNew) validChoices.push('__new__');
  if (!validChoices.includes(subDraft.playerId)) subDraft.playerId = eligible[0]?.id || reviewable[0]?.id || (anyNew ? '__new__' : '');
  const explanation = unrestricted
    ? 'Admin has disabled queue-distance and registered-team sub restrictions for this session. Team size, duplicate-name protection and registration closure still apply.'
    : opening
    ? `Opening four teams: the usual registration and queue-distance sub restrictions are waived (${openingTeamCount()}/4 teams have gone on). The first team still needs an open spot.`
    : `${ruleOverrides.sub_registered?'Unregistered substitutes are allowed.':'Substitutes must already be signed up.'} ${ruleOverrides.sub_distance?'Queue-distance rule is waived.':'Registered substitutes must be at least three positions behind first.'} Select any eligible player from any device.`;
  return `<div class="sub-volunteer">
    <label class="sub-toggle"><input id="subOptIn" type="checkbox" ${subDraft.open?'checked':''} ${!validChoices.length?'disabled':''} /> <span><strong>Add a substitute for this team</strong><small>${maxTeamSize-count} open ${maxTeamSize-count===1?'spot':'spots'} available</small></span></label>
    <p class="hint">${explanation}</p>
    <p class="hint">Any device can select an eligible player who allows nominations. Only add someone who has agreed to substitute. Options marked “Admin exception needed” request a review; retry on the same browser if an admin approves. Players can turn off nominations in My Signups. Either the original signup device or the device adding the sub can withdraw the sub spot.</p>
    ${!validChoices.length ? '<p class="sub-ineligible">No eligible players under the current substitute rules.</p>' : ''}
    ${subDraft.open && validChoices.length ? `<form id="subForm" class="sub-fields">
      <label>Who is substituting?<select id="subPlayerChoice" name="subPlayerChoice" required>${choices}${anyNew ? `<option value="__new__" ${subDraft.playerId==='__new__'?'selected':''}>Someone not signed up yet${opening||unrestricted||ruleOverrides.sub_registered?'':' · Admin exception needed'}</option>` : ''}</select></label>
      ${anyNew && subDraft.playerId==='__new__' ? '<div class="v128-sub-name"><label>First name<input id="subNewName" class="v128-first" maxlength="45" placeholder="Alex" required></label><label>Last initial<input id="subNewInitial" class="v128-initial" maxlength="1" placeholder="R" required></label></div>' : ''}
      <button class="primary" type="submit">${reviewable.some(p=>p.id===subDraft.playerId)||(subDraft.playerId==='__new__'&&!opening&&!unrestricted&&!ruleOverrides.sub_registered)?'Request exception / retry':'Add selected player as a sub'}</button>
      <p class="message" id="subStatus" role="status"></p>
    </form>` : ''}
  </div>`;
}
// V1.40: a substitute can be withdrawn by its nominating browser OR by
// the browser holding the linked original player claim. Never transfer claims.
function subLeaveAuthorization(sub) {
  const subToken=ownedSubs[sub.id];
  if (subToken) return {kind:'sub',token:subToken};
  if (sub.source_player_id && teamById(sub.team_id)?.status==='waiting') {
    const originalToken=ownedPlayers[sub.source_player_id];
    if (originalToken) return {kind:'linked',token:originalToken};
  }
  return null;
}
function ownedTeamActions(team,members,volunteers) {
  const owned = [
    ...members.filter(player=>Object.hasOwn(ownedPlayers,player.id)).map(player=>({id:player.id,name:player.name,kind:'player'})),
    ...volunteers.filter(sub=>subLeaveAuthorization(sub)).map(sub=>({id:sub.id,name:sub.name,kind:'sub'}))
  ];
  if(!owned.length)return '';
  return `<div class="queue-my-team-actions" role="group" aria-label="Your signups for ${safe(team.name)}">
    <span class="queue-my-team-label">Your signup${owned.length===1?'':'s'}</span>
    ${owned.map(entry=>`<div class="queue-my-team-entry"><span>${safe(entry.name)}${entry.kind==='sub'?' · SUB':''}</span><button type="button" class="secondary small queue-leave-button" data-leave-kind="${entry.kind}" data-leave-id="${safe(entry.id)}" ${selfLeaving?'disabled':''} aria-label="${entry.kind==='sub'?'Leave substitute spot':'Leave team'} for ${safe(entry.name)} on ${safe(team.name)}">${entry.kind==='sub'?'Leave Sub Spot':'Leave Team'}</button></div>`).join('')}
  </div>`;
}
function liveDestinationOptions(player) {
  const waiting = sortTeams(teams.filter(t=>t.status==='waiting'));
  const selection=pendingLivePlayerDestinations.get(player.id) || player.team_id;
  return waiting.map(t=>{
    const full=teamCount(t)>=maxTeamSize && t.id!==player.team_id;
    return `<option value="${safe(t.id)}" ${selection===t.id?'selected':''} ${full?'disabled':''}>${safe(t.name)} (${teamCount(t)}/${maxTeamSize}${full?' full':''})</option>`;
  }).join('');
}
function livePlayerManagement(team,members,volunteers) {
  if(!admin) return '';
  const playerRows=members.map(player=>`<div class="live-admin-player-row">
    <span class="live-admin-player-name">${lineupPlayerHtml(player)}${adminGroupBadge(player.id)}</span>
    <label class="sr-only" for="liveMovePlayer-${safe(player.id)}">Move ${safe(player.name)} to team</label>
    <select id="liveMovePlayer-${safe(player.id)}" data-live-player-choice="${safe(player.id)}" aria-label="Move ${safe(player.name)} to team">${liveDestinationOptions(player)}</select>
    <button type="button" class="secondary small" data-live-action="move-player" data-id="${safe(player.id)}" title="Move selected player to chosen team">Move</button>
    <button type="button" class="danger small" data-live-action="remove-player" data-id="${safe(player.id)}" title="Remove this player from the queue">Remove</button>
  </div>`).join('');
  const subRows=volunteers.map(sub=>`<div class="live-admin-player-row live-admin-sub-row">
    <span class="live-admin-player-name">${lineupPlayerHtml(sub)} <span class="sub-tag">SUB</span></span>
    <button type="button" class="danger small" data-live-action="remove-sub" data-id="${safe(sub.id)}">Remove sub</button>
  </div>`).join('');
  return `<section class="live-admin-roster" aria-label="Admin roster controls for ${safe(team.name)}">
    <div class="live-admin-heading">⚙ Admin · Manage players <span class="live-duplicate-legend">* possible duplicate name</span></div>
    ${liveSignupGroupSummary(members)}
    ${liveSameBrowserSummary(members)}
    ${playerRows || (!volunteers.length ? '<p class="hint">No players in this team.</p>':'' )}${subRows}
  </section>`;
}
function liveTeamManagement(team) {
  if(!admin) return '';
  const choice=pendingLiveTeamCourts.has(team.id)?pendingLiveTeamCourts.get(team.id):(team.court_id||'');
  const options=`<option value="" ${!choice?'selected':''}>Unassigned</option>`+sortCourts(courts).map(c=>
    `<option value="${safe(c.id)}" ${choice===c.id?'selected':''}>${safe(c.name)}</option>`).join('');
  return `<section class="live-team-management" aria-label="Admin controls for ${safe(team.name)}">
    <div class="live-admin-heading">⚙ Admin · Move team</div>
    <label class="sr-only" for="liveCourt-${safe(team.id)}">Destination court for ${safe(team.name)}</label>
    <select id="liveCourt-${safe(team.id)}" data-live-court-choice="${safe(team.id)}">${options}</select>
    <button type="button" class="secondary small" data-live-action="move-team-court" data-id="${safe(team.id)}">Move Court</button>
    <button type="button" class="secondary small" data-live-action="move-team-up" data-id="${safe(team.id)}" aria-label="Move ${safe(team.name)} forward in queue">↑ Earlier</button>
    <button type="button" class="secondary small" data-live-action="move-team-down" data-id="${safe(team.id)}" aria-label="Move ${safe(team.name)} back in queue">↓ Later</button>
  </section>`;
}

function teamCard(team,isNext=false,place=1,timing=publicTiming()) {
  const items = roster(team);
  const standIns = teamSubs(team);
  const count = items.length+standIns.length;
  return `<div class="team-row ${isNext?'next':''}${count<maxTeamSize?' v136-incomplete':''}">
    <div class="queue-rank" aria-label="Queue position ${place}">${isNext?'★':place}</div>
    <div class="queue-team-details">
      <div class="team-name">${safe(team.name)} <span class="team-capacity">${count}/${maxTeamSize} players</span></div>
      ${isNext?'<div class="next-callout">FIRST IN LINE · NEXT AVAILABLE COURT</div>':''}
      <div class="v136-team-info"><span class="v136-wait" data-v136-wait="${place}">${safe(waitLabel(timing,place))}</span>${count<maxTeamSize?`<span class="v136-open">${safe(openSpotsLabel(count,maxTeamSize))}</span>`:''}</div>
      ${count<maxTeamSize && !registrationClosed ? `<button type="button" class="secondary small join-team-button" data-join-team="${safe(team.id)}" aria-label="Join ${safe(team.name)} with ${maxTeamSize-count} open spots">＋ Join Team · ${maxTeamSize-count} ${maxTeamSize-count===1?'spot':'spots'} open</button>` : `<span class="team-full-badge">${registrationClosed?'Registration closed':'Team full'}</span>`}
      <div class="queue-roster">${count ? [
        ...items.map(player=>publicRosterChip(player,lineupPlayerHtml)),
        ...standIns.map(sub=>`<span class="roster-chip sub-roster-chip">${lineupPlayerHtml(sub)} <span class="sub-tag">SUB</span></span>`)
      ].join(''):'<span class="roster-empty">No players signed up yet</span>'}</div>
      ${ownedTeamActions(team,items,standIns)}
      ${livePlayerManagement(team,items,standIns)}
      ${liveTeamManagement(team)}
      ${isNext?subFormHtml(team):''}
    </div>
  </div>`;
}

function renderPublic() {
  refreshLiveDuplicateHints();
  const signupEntry = $('openSignup');
  if (signupEntry) {signupEntry.disabled=registrationClosed || maintenancePaused;signupEntry.title=maintenancePaused?'Queue paused for admin maintenance':registrationClosed?'Registration is closed for today':'';}

  // Keep a selected team if it is still eligible while auto-refreshing.
  const chosen = $('teamChoice').value;
  const available = sortTeams(teams.filter(team => team.status === 'waiting'));
  $('teamChoice').innerHTML = '<option value="">Choose a team</option>' + available.map(team => {
    const count = teamCount(team);
    const full = count >= maxTeamSize;
    return `<option value="${safe(team.id)}" ${full?'disabled':''}>${safe(team.name)} · ${count}/${maxTeamSize}${full?' · FULL':''}</option>`;
  }).join('');
  if (available.some(team => team.id === chosen && teamCount(team) < maxTeamSize)) {
    $('teamChoice').value = chosen;
  }

  syncGroupSignup();
  // A player can follow their team from a different device using the dropdown.
  const selectedFollow = followedTeam;
  const followable = sortTeams(teams.filter(team => team.status !== 'done'));
  $('followTeam').innerHTML = '<option value="">Choose your team</option>' + followable.map(team =>
    `<option value="${safe(team.id)}">${safe(team.name)} · ${teamCount(team)} players</option>`).join('');
  if (followable.some(team => team.id === selectedFollow)) $('followTeam').value = selectedFollow;
  else if (selectedFollow) {
    setFollow('');
    $('followStatus').textContent = 'Your team has finished or was removed. Choose a new team to follow.';
  }
  // One shared FIFO line: every court takes the first waiting team, not a matchup.
  const waiting = sortTeams(teams.filter(team => team.status === 'waiting'));
  checkFollowAlert(waiting);
  const courtNames = sortCourts(courts).map(court => safe(court.name)).join(' · ');
  const timing=publicTiming();
  const followingTeams = waiting.slice(1);
  const shownFollowingTeams = showAllFollowingTeams ? followingTeams : followingTeams.slice(0,3);
  const hiddenFollowingCount = Math.max(0, followingTeams.length - 3);
  $('courtGrid').innerHTML = `<article class="court-card single-queue">
    <div class="court-top"><h3>🏐 Live team lineup</h3><span class="tag">${waiting.length} teams in line</span></div>
    <div class="hint">Next available court: ${courtNames || 'No courts configured'}</div>
    <div class="v136-timing"><strong id="v136TimingSummary">${safe(timingSummary(timing))}</strong><span>Approximate waits, based on team calls across both courts. No court assignments; actual game endings are not recorded.</span></div>
    ${maintenancePaused ? '<div class="day-closed-banner" role="status">⛔ ADMIN WORK IN PROGRESS — visitor changes paused</div>' : registrationClosed ? '<div class="day-closed-banner" role="status">🔒 Registration is closed for today. See you next session!</div>' : ''}
    <div class="public-court-actions top-queue-actions" role="group" aria-label="Queue controls">
      ${button('↶ Previous Team','undo','queue','secondary',publicRotating || maintenancePaused)}
      ${button('▶ Next Team','advance','queue','primary',publicRotating || maintenancePaused || !waiting.length || !courts.length)}
      ${bellMarkup}
    </div>
    ${!admin ? '<p class="hint queue-admin-hint">Next and Previous: enter the shared 4-digit court PIN. Admins can use both without a PIN.</p>' : ''}
    <div class="subtitle">UP NEXT</div>
    ${waiting.length ? teamCard(waiting[0],true,1,timing) : '<div class="empty">No teams waiting</div>'}
    ${followingTeams.length ? `<div class="following-heading"><div class="subtitle">Teams following in queue</div><span class="hint">${followingTeams.length} waiting behind first</span></div>
      <div id="followingTeamsList">${shownFollowingTeams.map((team,index)=>teamCard(team,false,index+2,timing)).join('')}</div>
      ${hiddenFollowingCount ? `<button type="button" class="secondary queue-expand-button" data-queue-toggle="true" aria-controls="followingTeamsList" aria-expanded="${showAllFollowingTeams}">${showAllFollowingTeams ? 'Show Less ↑' : `Show More ↓ (${hiddenFollowingCount} more ${hiddenFollowingCount===1?'team':'teams'})`}</button>` : ''}` : ''}
  </article>`;

  nextBell.paint();
  renderHistory();
  renderAttendance();
  $('playerCount').textContent = `${players.length} players · ${subs.length} subs`;
  renderMySignups();
  const directoryMarkup = sortTeams(teams.filter(team => team.status !== 'done')).map(team => {
    const members = roster(team);
    const volunteers = teamSubs(team);
    return `<div class="directory-card">
      <strong>${teamTitle(team)}</strong>
      <div class="hint">${safe(courtById(team.court_id)?.name || 'Unassigned')} · ${safe(team.status)}</div>
      <div class="players">${members.length+volunteers.length?formattedTeamRoster(team):'No signups yet'}</div>
    </div>`;
  }).join('') || '<div class="empty">No teams yet. Ask an admin to add them.</div>';
  $('teamDirectory').innerHTML = directoryMarkup;
  $('activeTeamsQuickDirectory').innerHTML = directoryMarkup;
  $('activeTeamsQuickCount').textContent = $('playerCount').textContent;
}

function renderPreviousTeam() {
  const entry = currentSessionHistory()[0];
  const host = $('recentTeamPanel');
  if (!host) return;
  host.classList.toggle('has-recent-team', Boolean(entry));
  $('recentTeamLabel').textContent = 'LAST TEAM CALLED';
  $('recentTeamCalledTime').textContent = entry?.completed_at ? 'Called at ' + new Date(entry.completed_at).toLocaleTimeString('en-US',{timeZone:'America/Denver',hour:'numeric',minute:'2-digit'}) : '';
  $('recentTeamName').textContent = entry?.team_name || 'No previous team yet';
  let members = Array.isArray(entry?.roster) ? entry.roster : [];
  $('recentTeamPlayers').innerHTML = members.length
    ? members.map(person=>`<span class="recent-player${person.is_sub?' recent-player-sub':''}">${playerHtml(person)}${person.is_sub?' <span class="sub-tag">SUB</span>':''}</span>`).join('')
    : (entry ? 'No players were signed up for that team.' : 'Press Next Team to see who just went on.');
}

function renderHistory() {
  renderPreviousTeam();
  const host = $('historyList');
  if (!host) return;
  const limit=Date.now()-30*24*60*60*1000;
  const entries=completed.filter(h=>new Date(h.completed_at).getTime()>=limit);
  const byDate=new Map();
  for (const entry of entries) {
    const key=historyDayKey(entry.completed_at);
    if (!byDate.has(key)) byDate.set(key,[]);
    byDate.get(key).push(entry);
  }
  host.innerHTML = byDate.size ? [...byDate].map(([date,items])=>{
    const isOpen=expandedHistoryDays.has(date);
    const description=DAY_LABEL.format(new Date(items[0].completed_at));
    return `<section class="history-day">
      <button type="button" class="history-day-button" data-history-day="${safe(date)}" aria-expanded="${isOpen}">
        <span><strong>📅 ${safe(description)}</strong><small>${items.length} ${items.length===1?'team':'teams'} played</small></span>
        <span aria-hidden="true">${isOpen?'▴':'▾'}</span>
      </button>
      ${isOpen ? `<div class="history-day-content">${items.map(item=>{
        const roster=Array.isArray(item.roster)?item.roster:[];
        const time=new Date(item.completed_at).toLocaleTimeString('en-US',{timeZone:'America/Denver',hour:'numeric',minute:'2-digit'});
        return `<article class="directory-card"><strong>${safe(item.team_name)}</strong>
          <div class="hint">${safe(time)} · ${roster.length} ${roster.length===1?'player':'players'}</div>
          <div class="players">${roster.length ? roster.map(person=>`${playerHtml(person)}${person.is_sub?' <span class="sub-tag">SUB</span>':''}`).join(' · ') : 'No players registered'}</div>
        </article>`;
      }).join('')}</div>` : ''}
    </section>`;
  }).join('') : '<div class="empty">No saved games during the past 30 days.</div>';
  $('historyCount').textContent=`${entries.length} previous ${entries.length===1?'team':'teams'} · ${byDate.size} ${byDate.size===1?'day':'days'}`;
}
// Attendance is derived from archived team rosters and current signups.
// It does not infer physical attendance: archived means "called to court".
function attendanceForDay(day) {
  const found = new Map();
  const normalize = name => String(name ?? '').trim().replace(/\s+/g,' ').toLocaleLowerCase('en-US');
  const touch = (name,team,isSub,called) => {
    const cleaned=String(name ?? '').trim().replace(/\s+/g,' ');
    const key=normalize(cleaned);
    if(!key) return;
    if(!found.has(key)) found.set(key,{name:cleaned,calledTeams:new Set(),waitingTeams:new Set(),sub:false});
    const person=found.get(key);
    // Prefer the original spelling from the first archived appearance.
    if(called) person.calledTeams.add(String(team ?? 'Team'));
    else person.waitingTeams.add(String(team ?? 'Team'));
    if(isSub) person.sub=true;
  };
  const oldest=Date.now()-30*24*60*60*1000;
  for(const item of completed) {
    const ts=new Date(item.completed_at).getTime();
    if(!Number.isFinite(ts)||ts<oldest||historyDayKey(item.completed_at)!==day)continue;
    for(const member of Array.isArray(item.roster)?item.roster:[])
      touch(member.name,item.team_name,member.is_sub===true,true);
  }
  // Active signups are current-day participation, even if signed up in advance.
  if(day===historyDayKey(new Date())) {
    for(const person of players) touch(person.name,teamById(person.team_id)?.name||'Team',false,false);
    for(const person of subs) touch(person.name,teamById(person.team_id)?.name||'Team',true,false);
  }
  return [...found.values()].sort((a,b)=>a.name.localeCompare(b.name,undefined,{sensitivity:'base'}));
}
// V1.19: conservative name-review cues for the Players Today tab ONLY.
// These are hints for humans, never a claim of identity or evidence of fraud.
function attendanceComparisonName(value) {
  return String(value ?? '')
    .normalize('NFKD').replace(/[\u0300-\u036f]/g,'')
    .toLocaleLowerCase('en-US')
    .replace(/[^\p{L}\p{N}]+/gu,' ')
    .trim().replace(/\s+/g,' ');
}
function isObviousPlaceholderName(value) {
  const raw=String(value ?? '').trim();
  const name=attendanceComparisonName(raw);
  if(!name || !/[\p{L}]/u.test(name)) return true;
  if(new Set([
    'test','testing','test name','test player','test user',
    'fake','fake name','fake player','fakename','not real',
    'dummy','dummy name','sample','sample player','placeholder',
    'no name','noname','unknown','anonymous','none','n a',
    'asdf','asdfgh','asdfghjkl','qwerty','qwertyuiop',
    'abc','abc123','xyz','xxx','lol','haha','hahaha',
    'player','player name','your name','first last','name',
    'john doe','jane doe','delete me','tbd'
  ]).has(name)) return true;
  if(/^(?:test|fake|dummy|sample|player|guest|user|name)\s*\d{1,5}$/u.test(name)) return true;
  const condensed=name.replace(/\s/g,'');
  if(/^(.)\1{5,}$/u.test(condensed)) return true;
  if(/^(?:asdf|qwerty|zxcv)[a-z\d]*$/u.test(condensed)) return true;
  return false;
}
// Only consider a single small typo, diacritic/punctuation variants, or a
// single-name vs full-name/initial variant. Different people may still match.
function attendanceOneEditApart(a,b) {
  if(a===b || Math.abs(a.length-b.length)>1) return false;
  let i=0,j=0,differences=0;
  while(i<a.length && j<b.length) {
    if(a[i]===b[j]) {i++;j++;continue;}
    if(++differences>1)return false;
    if(a.length>b.length)i++;
    else if(b.length>a.length)j++;
    else {i++;j++;}
  }
  return differences + (i<a.length || j<b.length ? 1 : 0) <= 1;
}
function possibleAttendanceDuplicate(a,b) {
  const x=attendanceComparisonName(a),y=attendanceComparisonName(b);
  if(!x || !y) return false;
  if(x===y) return true;
  const first=x.split(' '),second=y.split(' ');
  if(first.length===second.length && x.length>=5 && y.length>=5 && attendanceOneEditApart(x,y))return true;
  // First name plus surname initial (e.g. "Luis R" / "Luis Rodriguez").
  if(first.length===2 && second.length===2 && first[0]===second[0] &&
      ((first[1].length===1 && second[1].startsWith(first[1])) ||
       (second[1].length===1 && first[1].startsWith(second[1]))))return true;
  // A bare first name and the same first name with a surname may be the same person.
  if(first.length===1 && second.length>=2 && first[0].length>=4 && first[0]===second[0])return true;
  if(second.length===1 && first.length>=2 && second[0].length>=4 && first[0]===second[0])return true;
  return false;
}
function attendanceNameFlags(people) {
  return people.map((person,index) => {
    if(isObviousPlaceholderName(person.name))return {type:'suspect',similar:[]};
    const similar=people.filter((other,j)=>j!==index && !isObviousPlaceholderName(other.name) &&
      possibleAttendanceDuplicate(person.name,other.name)).map(p=>p.name);
    return similar.length?{type:'duplicate',similar:similar.slice(0,3)}:null;
  });
}

function renderAttendance() {
  const dayPicker=$('attendanceDay'), host=$('attendanceList');
  if(!dayPicker||!host)return;
  const today=historyDayKey(new Date());
  const threshold=Date.now()-30*24*60*60*1000;
  const days=new Set([today]);
  for(const entry of completed) {
    const ts=new Date(entry.completed_at).getTime();
    if(Number.isFinite(ts)&&ts>=threshold)days.add(historyDayKey(entry.completed_at));
  }
  const dayOptions=[...days].sort((a,b)=>b.localeCompare(a));
  if(!selectedAttendanceDay || !days.has(selectedAttendanceDay))selectedAttendanceDay=today;
  dayPicker.innerHTML=dayOptions.map(day=>{
    const label=day===today?'Today — '+DAY_LABEL.format(new Date(day+'T18:00:00Z')):DAY_LABEL.format(new Date(day+'T18:00:00Z'));
    return `<option value="${safe(day)}">${safe(label)}</option>`;
  }).join('');
  dayPicker.value=selectedAttendanceDay;
  const people=attendanceForDay(selectedAttendanceDay);
  $('attendanceDeviceToggle').classList.toggle('hidden',!admin);
  $('attendanceShowDeviceCodes').checked = admin && showAdminDeviceCodes;
  const flags=attendanceNameFlags(people);
  const duplicates=flags.filter(flag=>flag?.type==='duplicate').length;
  const suspects=flags.filter(flag=>flag?.type==='suspect').length;
  const flagCount=$('attendanceFlagCount');
  if(flagCount) flagCount.textContent=duplicates || suspects ?
    `${duplicates} possible duplicate${duplicates===1?'':'s'} · ${suspects} questionable name${suspects===1?'':'s'}` :
    'No names flagged for review';
  // Count once for identical normalized names, including accent/punctuation
  // variants. Keep both spellings visible and yellow-flagged in the review list.
  // Fuzzy similarities (e.g. Alex vs Alexa) stay separate; they are NOT proof
  // that two real people are the same person.
  const uniqueByName = new Map();
  for (const person of people) {
    const key = attendanceComparisonName(person.name) || person.name.toLocaleLowerCase('en-US');
    if (!uniqueByName.has(key)) uniqueByName.set(key,{called:false,waiting:false});
    const record=uniqueByName.get(key);
    record.called ||= person.calledTeams.size>0;
    record.waiting ||= person.waitingTeams.size>0;
  }
  const uniqueCount=uniqueByName.size;
  const called=[...uniqueByName.values()].filter(p=>p.called).length;
  const waiting=[...uniqueByName.values()].filter(p=>p.waiting && !p.called).length;
  $('attendanceCount').textContent=`${uniqueCount} unique ${uniqueCount===1?'player':'players'}`;
  $('attendanceSummary').innerHTML=`<span><strong>${uniqueCount}</strong> unique names</span><span><strong>${called}</strong> called to court</span>${selectedAttendanceDay===today?`<span><strong>${waiting}</strong> waiting only</span>`:''}`;
  host.innerHTML=people.length ? `<ul class="attendance-people">${people.map((person,index)=>{
    const calledTeams=[...person.calledTeams];
    const waitingTeams=[...person.waitingTeams];
    const details=[calledTeams.length?'Called: '+calledTeams.join(', '):'',waitingTeams.length?'Signed up: '+waitingTeams.join(', '):''].filter(Boolean).join(' · ');
    const flag=flags[index];
    const badge=flag?.type==='suspect' ? '<span class="attendance-review-badge attendance-review-suspect">⚠ Possible fake / test name</span>' :
      flag?.type==='duplicate' ? `<span class="attendance-review-badge attendance-review-duplicate">⚠ Possible duplicate${flag.similar.length?': '+safe(flag.similar.join(', ')):''}</span>` : '';
    // Attendance may include archived players who are no longer registered;
    // their current browser code is unavailable and is never guessed.
    const browserCodes=admin && showAdminDeviceCodes ? [
      ...players.filter(p=>attendanceComparisonName(p.name)===attendanceComparisonName(person.name)).map(p=>adminDeviceCode('player',p.id)),
      ...subs.filter(p=>attendanceComparisonName(p.name)===attendanceComparisonName(person.name)).map(p=>adminDeviceCode('sub',p.id))
    ].filter(Boolean) : [];
    const codes=[...new Set(browserCodes)];
    return `<li class="attendance-person${flag?' attendance-flag-'+flag.type:''}"><span class="attendance-person-name">${safe(person.name)}${person.sub?' <span class="sub-tag">SUB</span>':''}${codes.map(code=>` <span class="admin-device-code" title="Admin-only code for an active browser signup">Browser: ${safe(code)}</span>`).join('')}</span><span class="attendance-person-detail">${safe(details)}${badge?`<span class="attendance-review-reason">${badge}</span>`:''}</span><span class="attendance-status ${calledTeams.length?'attendance-called':'attendance-waiting'}">${calledTeams.length?'Called to court':'Waiting'}</span></li>`;
  }).join('')}</ul>` : '<p class="empty">No players recorded for this date.</p>';
}
$('attendanceDay').addEventListener('change',event=>{
  selectedAttendanceDay=event.target.value;
  renderAttendance();
});
$('historyList').addEventListener('click',event=>{
  const b=event.target.closest('button[data-history-day]');
  if (!b) return;
  const day=b.dataset.historyDay;
  if (expandedHistoryDays.has(day)) expandedHistoryDays.delete(day);
  else expandedHistoryDays.add(day);
  renderHistory();
});

function renderMySignups() {
  const host = $('mySignups');
  if (!host) return;
  const members = players.filter(p=>Object.hasOwn(ownedPlayers,p.id));
  const standIns = subs.filter(s=>subLeaveAuthorization(s));
  const records = [
    ...members.map(p=>({...p,kind:'player'})),
    ...standIns.map(s=>({...s,kind:'sub'}))
  ];
  host.innerHTML = records.length ? records.map(person => {
    const team = teamById(person.team_id);
    const label = person.kind==='sub'?'SUB':'PLAYER';
    const allow=person.allow_sub_nominations_v141!==false;
    const preference=person.kind==='player' && team?.status==='waiting' && typeof person.allow_sub_nominations_v141==='boolean' ? `<label class="sub-toggle v141-sub-preference"><input type="checkbox" data-sub-preference="${safe(person.id)}" ${allow?'checked':''} ${subPreferenceBusy.has(person.id)||maintenancePaused?'disabled':''}><span>Allow other players to add me as a substitute<small>${allow?'Anyone eligible can nominate you.':'Only this signup device can nominate you.'}</small></span></label>` : '';
    return `<div class="my-signup-row">
      <div><strong>${safe(person.name)}</strong> <span class="sub-tag">${label}</span>
      <div class="hint">${safe(team?.name || 'Team removed')}${showPlayerPositions && person.preferred_position && person.preferred_position !== 'Flexible / Any' ? ` · ${safe(person.preferred_position)}` : ''}</div>${preference}</div>
      <button class="danger small" type="button" data-leave-kind="${person.kind}" data-leave-id="${safe(person.id)}" ${selfLeaving?'disabled':''}>Leave ${person.kind==='sub'?'sub spot':'team'}</button>
    </div>`;
  }).join('') : '<p class="hint">No active signups you can manage yet. After joining a team, volunteering as a sub, or being selected as a sub, a Leave button will appear here.</p>';
}

function adminDeviceCode(kind,id) { return adminDeviceCodes.get(`${kind}:${id}`) || null; }
function adminDeviceCodeMarkup(kind,id) {
  if(!showAdminDeviceCodes) return '';
  const code=adminDeviceCode(kind,id);
  return `<span class="admin-device-code" title="Browser registration code, not a physical phone ID">Browser: ${code?safe(code):'Not available'}</span>`;
}
// V1.30: browser approval restrictions are separate from hard browser bans.
let adminSoftSignups=new Map();
let browserLinkSignature='';
async function linkOwnedBrowser(){
  if(!db)return;
  const claims=[...players.filter(p=>ownedPlayers[p.id]).map(p=>({kind:'player',id:p.id,token:ownedPlayers[p.id]})),...subs.filter(p=>ownedSubs[p.id]).map(p=>({kind:'sub',id:p.id,token:ownedSubs[p.id]}))];
  if(!claims.length)return;
  try{
    const device=getDeviceId();const signature=device+'|'+claims.map(c=>c.kind+':'+c.id).sort().join('|');
    if(signature===browserLinkSignature)return;
    await rpc('vb_bind_review_browser_v130',{p_device:device,p_claims:claims});browserLinkSignature=signature;
  }catch(error){console.warn('Browser approval link unavailable:',error?.message);}
}
function adminDeviceBanButton(kind,id) {
  const code=adminDeviceCode(kind,id);
  const restriction=adminSoftSignups.get(`${kind}:${id}`);
  return `<button type="button" class="secondary small" data-action="deviceOnlyBan" data-device-kind="${kind}" data-id="${safe(id)}" ${!code?'disabled title="No browser identifier for this signup"':''}>Ban Browser Only</button>
  <button type="button" class="secondary small v130-soft-button${restriction?.restricted?' is-restricted':''}" data-action="${restriction?.restricted?'removeSoftBrowser':'softBrowser'}" data-device-kind="${kind}" data-id="${safe(id)}" ${!restriction?'disabled title="Ask the original signup browser to refresh"':''}>${restriction?.restricted?'Remove Approval Requirement':'Require Browser Approval'}</button>`;
}
function renderBlockedDevices() {
  const host=$('blockedDeviceList');
  if(!host || !admin) return;
  host.innerHTML=adminDeviceBlocks.length ? adminDeviceBlocks.map(item=>`
    <div class="admin-team admin-device-block"><strong>Browser ${safe(item.device_code)}</strong>
      <span class="hint">· Associated with ${safe(item.source_name)}</span>
      <div class="actions"><button type="button" class="secondary small" data-device-unblock="${safe(item.device_code)}">Unblock Browser</button></div>
    </div>`).join('') : '<p class="hint">No browser-only bans.</p>';
}
async function loadAdminDeviceData() {
  if(!admin || !db){adminDeviceCodes.clear();adminSignupGroups.clear();adminDeviceBlocks=[];return;}
  try {
    const [codes,blocks]=await Promise.all([
      rpc('vb_admin_device_codes',{}),
      rpc('vb_admin_list_device_blocks',{})
    ]);
    // Optional read-only V1.22 RPC. Failure never disables existing browser tools.
    try {
      const groups=await rpc('vb_admin_registration_groups',{});
      adminSignupGroups=new Map((groups||[]).map(item=>[item.signup_id,{
        code:item.submission_code,size:Number(item.group_size),
        names:Array.isArray(item.member_names)?item.member_names:[],browser:item.browser_code
      }]));
    } catch(error) {
      adminSignupGroups.clear();
      console.warn('V1.22 signup group lookup unavailable; run V1.22 Supabase TXT:',explain(error));
    }
    adminDeviceCodes=new Map((codes||[]).map(row=>[`${row.kind}:${row.signup_id}`,row.device_code]));
    adminDeviceBlocks=blocks||[];
    renderBlockedDevices();
    renderAdmin();
    renderPublic(); // Group badges and duplicate hints refresh after admin data loads.
  } catch(error) {
    adminDeviceCodes.clear();
    adminSignupGroups.clear();
    adminDeviceBlocks=[];
    renderBlockedDevices();
    message('adminStatus','Browser management unavailable: '+explain(error)+' Run V1.21 Supabase changes TXT.',true);
  }
}
function updateDayControls() {
  const end=$('endDayBtn'), resume=$('resumeDayBtn');
  if(!end || !resume) return;
  end.classList.toggle('hidden',registrationClosed);
  resume.classList.toggle('hidden',!registrationClosed);
  end.disabled=registrationClosed || saving;
  resume.disabled=!registrationClosed || saving;
  $('endDayStatus').textContent=registrationClosed?'🔒 Closed · Resume Day available':'🟢 Open';
}
function renderAdmin() {
  if (!admin) return;
  updateDayControls();
  paintRuleOverrides();
  const editing = document.activeElement;
  // Don't overwrite an unfinished input/select while live updates arrive.
  if (editing && $('adminPanel').contains(editing) &&
     ['INPUT','SELECT','TEXTAREA'].includes(editing.tagName)) return;

  $('maxTeamSize').value = String(maxTeamSize);
  $('showPlayerPositions').checked = showPlayerPositions;
  paintRuleOverrides();
  $('adminShowDeviceCodes').checked = showAdminDeviceCodes;
  const choices = '<option value="">Unassigned</option>' + sortCourts(courts)
    .map(court => `<option value="${safe(court.id)}">${safe(court.name)}</option>`).join('');

  $('courtAdminList').innerHTML = sortCourts(courts).map(court =>
    `<div class="court-admin-row"><strong>${safe(court.name)}</strong>
      <div class="actions">${button('Rename','renameCourt',court.id)}
        ${button('Remove court','deleteCourt',court.id,'danger')}</div></div>`
  ).join('') || '<div class="empty">No courts.</div>';

  $('adminTeams').innerHTML = sortTeams(teams).map(team => `
    <div class="admin-team"><h4>${teamTitle(team)} <span class="hint">· ${safe(team.status)}</span></h4>
      <div class="actions">${button('Rename','editTeam',team.id)}
        ${button('Wait','wait',team.id)}${button('Remove team','deleteTeam',team.id,'danger')}
      </div><p class="hint">Move court or change queue order directly from Live team lineup.</p></div>`).join('') || '<div class="empty">No teams configured.</div>';
  document.querySelectorAll('[data-team-court]').forEach(select => {
    const team = teamById(select.dataset.teamCourt);
    const target = pendingDestinations.has(team.id) ? pendingDestinations.get(team.id) : (team.court_id || '');
    select.value = target;
  });


  $('adminPlayers').innerHTML = [...players].sort((a,b) => a.name.localeCompare(b.name)).map(player => `
    <div class="admin-team"><strong>${safe(player.name)}</strong> ${adminDeviceCodeMarkup('player',player.id)}
      <span class="hint">${showPlayerPositions && player.preferred_position && player.preferred_position !== 'Flexible / Any' ? `· ${safe(player.preferred_position)} · ` : '· '}${safe(teamById(player.team_id)?.name || 'Unknown team')}</span>
      <div class="actions">${button('Rename','renamePlayer',player.id)}
        ${button('Change position','editPosition',player.id)}
        <select aria-label="Move ${safe(player.name)} to team" data-live-player-choice="${safe(player.id)}">${liveDestinationOptions(player)}</select>
        ${button('Move','movePlayer',player.id)}
        ${button('Remove','deletePlayer',player.id,'danger')}${button('Block Name','blockPlayer',player.id,'danger')}
        ${adminDeviceBanButton('player',player.id)}</div></div>`
  ).join('') || '<div class="empty">No players signed up.</div>';
  if (subs.length) {
    $('adminPlayers').innerHTML += `<p class="hint">Temporary substitutes</p>` + [...subs].sort((a,b)=>a.name.localeCompare(b.name)).map(sub => `
      <div class="admin-team"><strong>${safe(sub.name)}</strong> <span class="sub-tag">SUB</span> ${adminDeviceCodeMarkup('sub',sub.id)}
      <span class="hint">· ${safe(teamById(sub.team_id)?.name || 'Unknown team')}</span>
      <div class="actions">${button('Remove sub','adminRemoveSub',sub.id,'danger')}${button('Block Name','blockSub',sub.id,'danger')}${adminDeviceBanButton('sub',sub.id)}</div></div>`).join('');
  }
  $('blockedPeopleList').innerHTML=blockedPeople.length ? blockedPeople.map(person=>
    `<div class="admin-team"><strong>${safe(person.display_name)}</strong> <span class="hint">${person.device_blocked?'· Name + browser blocked':'· Name blocked'}</span>
      <div class="actions">${button('Unblock','unblockPerson',person.normalized_name,'secondary')}</div></div>`
  ).join('') : '<p class="hint">No blocked player names.</p>';
}

async function loadBlockedPeople(){
  if(!admin || !db){blockedPeople=[];return;}
  try {blockedPeople=await rpc('vb_admin_list_blocks',{})||[];}
  catch(error){blockedPeople=[];message('adminStatus','Could not load the block list: '+explain(error),true);}
}

async function load(forceAdminRender=false) {
  if (!db) return;
  if (loading) {
    // Events arriving while a read is underway must not be lost.
    refreshQueuedDuringLoad = true;
    return;
  }
  loading = true;
  const readVersion = ++latestRead;
  try {
    const results = await Promise.all([
      db.from('courts').select('*').order('sort_order'),
      db.from('teams').select('*').order('queue_order'),
      db.from('players').select('*').order('created_at'),
      db.from('team_subs').select('id,team_id,name,preferred_position,source_player_id,created_at').order('created_at'),
      db.from('queue_settings').select('max_team_size,site_theme,show_player_positions,registration_closed,session_started_at,sub_restrictions_disabled,maintenance_paused,vb_rotation_revision_v135,vb_relax_similar_v142,vb_relax_browser_review_v142,vb_relax_sub_distance_v142,vb_relax_sub_registered_v142').eq('id',true).single(),
      db.from('completed_teams').select('id,team_name,roster,completed_at').gte('completed_at',new Date(Date.now()-30*86400000).toISOString()).order('completed_at',{ascending:false}).order('id',{ascending:false}).limit(1000),
      db.from('vb_last_sub_assignment').select('source_player_id,team_name,session_started_at'),
      db.rpc('vb_next_bell_state_v138')
    ]);
    for (const result of results.slice(0,6)) if (result.error) throw result.error;
    if (readVersion !== latestRead) return;
    [courts,teams,players,subs] = results.slice(0,4).map(result => result.data);
    maxTeamSize = results[4].data.max_team_size;
    registrationClosed = results[4].data.registration_closed===true;
    subRestrictionsDisabled = results[4].data.sub_restrictions_disabled===true;
    const q142=results[4].data;
    ruleOverrides={similar:q142.vb_relax_similar_v142===true,browser:q142.vb_relax_browser_review_v142===true,sub_distance:q142.vb_relax_sub_distance_v142===true||subRestrictionsDisabled,sub_registered:q142.vb_relax_sub_registered_v142===true||subRestrictionsDisabled};
    rulesReady=true;paintRuleOverrides();
    maintenancePaused = results[4].data.maintenance_paused===true;
    syncMaintenanceUI();
    sessionStartedAt = results[4].data.session_started_at;
    rotationRevision = results[4].data.vb_rotation_revision_v135;
    showPlayerPositions = results[4].data.show_player_positions !== false;
    savedSiteTheme = results[4].data.site_theme || 'default';
    if (!themePreviewPending) applyTheme(savedSiteTheme);
    completed = results[5].data;
    timingReadAt=Date.now();
    // An unapplied migration must not prevent the existing queue from loading.
    if(results[6].error) console.warn('Retained sub assignments unavailable:',results[6].error.message);
    lastSubAssignments = subAssignmentMap(results[6].data,sessionStartedAt);
    nextBell.apply(results[7].data);
    renderPublic();
    if (forceAdminRender) document.activeElement?.blur?.();
    renderAdmin();
    // Device management data is separate and admin-restricted. Refresh after
    // signup changes without blocking the public queue if an RPC fails.
    if(admin) void loadAdminDeviceData();
    void linkOwnedBrowser();
    void refreshSignupReviews();
    $('refreshBadge').textContent = 'Updated ' + new Date().toLocaleTimeString([], {hour:'numeric',minute:'2-digit'});
  } catch (error) {
    timingReadAt=0;refreshPublicTiming();nextBell.paint();
    $('refreshBadge').textContent = 'Refresh failed: ' + explain(error);
  } finally {
    loading = false;
    if (refreshQueuedDuringLoad) {
      refreshQueuedDuringLoad = false;
      scheduleRefresh(0);
    }
  }
}

async function checkAdmin() {
  if (!db) return;
  admin = false;
  const sessionResult = await db.auth.getSession();
  if (sessionResult.error) message('loginStatus',explain(sessionResult.error),true);
  const session = sessionResult.data?.session;
  if (session) {
    const result = await db.from('admin_users').select('user_id')
      .eq('user_id',session.user.id).maybeSingle();
    if (result.error) message('loginStatus',explain(result.error),true);
    else admin = !!result.data;
  }
  $('loginPanel').classList.toggle('hidden',admin);
  $('openApprovalQueue').classList.toggle('hidden',!admin);
  if(!admin){if(activeQuickDialog===$('approvalQueueBackdrop'))closeQuickDialog();$('openApprovalQueue').classList.remove('has-pending');$('approvalTopCount').textContent='0';$('approvalQueueStatus').textContent='';reviewSelection.clear();}
  syncMaintenanceUI();
  $('adminPanel').classList.toggle('hidden',!admin);
  $('logoutBtn').classList.toggle('hidden',!session);
  $('adminToggle').textContent = admin ? '⚙ Admin' : '⚙ Admin';
  $('adminToggle').setAttribute('aria-label', admin ? 'Open Admin Controls' : 'Open Admin Login');
  if (admin) {await loadBlockedPeople();await loadAdminDeviceData();renderAdmin();if (!$('adminSection').classList.contains('hidden')) void refreshWatchSettings();maybeOpenApprovalLink();}
  else {
    clearWatchSecret();$('watchTokenList').replaceChildren();$('watchStatus').textContent='';$('watchDelivery').textContent='Load settings to check delivery.';$('watchHealth').replaceChildren();blockedPeople=[];adminDeviceCodes.clear();adminSignupGroups.clear();adminDeviceBlocks=[];showAdminDeviceCodes=false;
    // Drop previous admin-only codes from the DOM after logout as well.
    $('adminPlayers').replaceChildren();
    $('blockedDeviceList').replaceChildren();
    $('nameAlertList').replaceChildren();$('nameAlertCount').textContent='0';$('trustedNameList').replaceChildren();$('trustedNameCount').textContent='0';$('trustedNameStatus').textContent='';$('ruleAlertList').replaceChildren();$('ruleAlertCount').textContent='0';adminSoftSignups.clear();$('browserApprovalList').replaceChildren();$('duplicateReviewList').replaceChildren();$('duplicateReviewBans').replaceChildren();$('duplicateReviewCount').textContent='0';
  }
  renderPublic(); // Admins bypass the PIN; everyone else must enter it at each rotation.
}

// Request a returned row for writes. This catches silent zero-row updates/deletes
// that otherwise look like success under Supabase/PostgREST RLS.
async function checkedMutation(query) {
  const result = await query.select('id');
  if (result.error) throw result.error;
  if (!result.data?.length) throw new Error('No record changed. Refresh and check admin permissions.');
}
async function runAdmin(action,success='Saved') {
  if (!admin || saving) return false;
  saving = true;
  $('adminPanel').classList.add('is-saving');
  try {
    await action();
    message('adminStatus',success);
    await load(true);
    return true;
  } catch (error) {
    message('adminStatus',explain(error),true);
    return false;
  } finally {
    saving = false;
    $('adminPanel').classList.remove('is-saving');
    updateDayControls();
  }
}
async function rpc(name,args) {
  const result = await db.rpc(name,args);
  if (result.error) throw result.error;
  return result.data;
}
// Friendly immediate feedback; the matching Supabase trigger is authoritative.
const blockedWords = [
  'fuck','fucker','fucking','motherfucker','shit','shitty','bullshit',
  'bitch','bitches','asshole','bastard','cunt','dick','dickhead',
  'pussy','cock','twat','whore','slut','retard','retarded',
  'nigger','nigga','faggot','fag','kike','spic'
];
const blockedSet = new Set(blockedWords);
function normalizeName(text) {
  return text.toLowerCase().replace(/[@4]/g,'a').replace(/3/g,'e')
    .replace(/[!1|]/g,'i').replace(/0/g,'o').replace(/[$5]/g,'s')
    .replace(/7/g,'t');
}
function containsProfanity(value) {
  const normalized = normalizeName(value);
  const tokens = normalized.match(/[a-z]+/g) || [];
  if (tokens.some(token => blockedSet.has(token))) return true;
  // Catch deliberate separators such as f.u.c.k; avoid scanning inside ordinary names.
  return blockedSet.has(tokens.join('')) && tokens.length > 1;
}
function normalizedPlayerName(name) {
  return name.trim().replace(/\s+/g,' ').toLowerCase();
}
function ensureUniquePlayerName(name, excludingId=null) {
  const normalized = normalizedPlayerName(name);
  if (players.some(player => player.id !== excludingId && normalizedPlayerName(player.name) === normalized) || subs.some(sub => normalizedPlayerName(sub.name) === normalized)) {
    throw new Error('That player name is already signed up. Please use a different name.');
  }
}
function validName(value,max=60) {
  const name = (value || '').trim();
  if (!name || name.length>max) throw new Error(`Enter a name between 1 and ${max} characters.`);
  if (containsProfanity(name)) throw new Error('Please choose a name without profanity or offensive slurs.');
  return name;
}

$('followTeam').addEventListener('change', event => setFollow(event.target.value));
$('dismissTeamAlert').addEventListener('click', () => { stopRingtone(); $('teamAlertBackdrop').classList.add('hidden'); });
$('enableNotifications').addEventListener('click', async () => {
  notificationsEnabled = true;
  try { localStorage.setItem(NOTIFICATIONS_KEY,'1'); } catch (_) {}
  // Enabling while already first in queue should be able to show the alert again.
  notifiedTeams.clear();
  updateNotificationButtons();
  if (!('Notification' in window) || !('requestPermission' in Notification)) {
    $('followStatus').textContent = 'In-page notifications enabled. Browser notifications are not supported on this device.';
    return;
  }
  try {
    const permission = await Notification.requestPermission();
    $('followStatus').textContent = permission === 'granted'
      ? 'Team popups and browser notifications enabled.'
      : 'Team popups enabled; browser notifications are not permitted.';
  } catch (_) { $('followStatus').textContent = 'Team popups enabled. Browser notifications unavailable.'; }
});
$('disableNotifications').addEventListener('click', () => {
  notificationsEnabled = false;
  try { localStorage.setItem(NOTIFICATIONS_KEY,'0'); } catch (_) {}
  $('teamAlertBackdrop').classList.add('hidden');
  $('followStatus').textContent = 'Popups and browser notifications disabled for this site on this device. Ringtone is controlled separately.';
  updateNotificationButtons();
});
updateNotificationButtons();

// V1.14: Center-screen animated registration result dialog. No auto-hide:
// players must see whether the entire group was accepted or rejected.
const signupResultOverlay = $('signupResultToast');
let signupResultReturnFocus = null;
function dismissSignupToast() {
  if (signupResultOverlay.classList.contains('hidden')) return;
  const wasError = signupResultOverlay.dataset.kind === 'error';
  signupResultOverlay.classList.add('hidden');
  signupBackdrop.inert=false;
  if ($('signupModalBackdrop').classList.contains('hidden')) {document.body.classList.remove('signup-modal-open');setPageInert(false);}
  const target = wasError && !$('signupModalBackdrop').classList.contains('hidden')
    ? $('playerName')
    : (signupResultReturnFocus?.isConnected && !signupResultReturnFocus.closest('.hidden')
        ? signupResultReturnFocus : $('openSignup'));
  signupResultReturnFocus = null;
  target?.focus?.({preventScroll:true});
}
function showSignupToast(kind, title, text) {
  signupResultReturnFocus = document.activeElement;
  signupResultOverlay.dataset.kind = kind;
  const dialog = signupResultOverlay.querySelector('.signup-result-dialog');
  dialog.setAttribute('role',kind === 'error' ? 'alertdialog' : 'dialog');
  $('signupToastEyebrow').textContent = kind === 'error' ? '⛔ NOT SIGNED UP' : kind==='pending'?'AWAITING APPROVAL':'YOU ARE ON THE LIST';
  $('signupToastTitle').textContent = title;
  $('signupToastMessage').textContent = text;
  $('signupResultAction').textContent = kind === 'error' ? 'Fix and try again' : kind==='pending'?'Got it':'Awesome, thanks!';
  signupResultOverlay.classList.remove('hidden');
  if (!signupBackdrop.classList.contains('hidden')) signupBackdrop.inert=true;
  setPageInert(true);
  document.body.classList.add('signup-modal-open');
  $('signupResultAction').focus({preventScroll:true});
}
$('closeSignupToast').addEventListener('click',dismissSignupToast);
$('signupResultAction').addEventListener('click',dismissSignupToast);
signupResultOverlay.addEventListener('click',event=>{
  if (event.target === signupResultOverlay) dismissSignupToast();
});
document.addEventListener('keydown',event=>{
  if (signupResultOverlay.classList.contains('hidden')) return;
  if (event.key === 'Escape') { event.preventDefault(); event.stopImmediatePropagation(); dismissSignupToast(); return; }
  if (event.key !== 'Tab') return;
  const focusable = [$('closeSignupToast'), $('signupResultAction')];
  const first = focusable[0], last = focusable[1];
  if (event.shiftKey && document.activeElement === first) {event.preventDefault();last.focus();}
  else if (!event.shiftKey && document.activeElement === last) {event.preventDefault();first.focus();}
});

// Signup is in an accessible top-of-page modal, not a permanent page section.
const signupBackdrop = $('signupModalBackdrop');
let signupPreviousFocus = null;
function openSignupModal(selectedTeam = '') {
  if (!document.documentElement.classList.contains('rules-accepted')) return;
  signupPreviousFocus = document.activeElement;
  signupBackdrop.classList.remove('hidden');
  setPageInert(true);
  document.body.classList.add('signup-modal-open');
  if (selectedTeam && [...$('teamChoice').options].some(option=>option.value===selectedTeam && !option.disabled)) $('teamChoice').value=selectedTeam;
  $('signupStatus').textContent='';
  $('playerName').focus({preventScroll:true});
}
function closeSignupModal() {
  signupBackdrop.classList.add('hidden');
  clearReviewPrompt();
  if (signupResultOverlay.classList.contains('hidden')) {document.body.classList.remove('signup-modal-open');setPageInert(false);}
  (signupPreviousFocus?.isConnected ? signupPreviousFocus : $('openSignup')).focus({preventScroll:true});
}
$('openSignup').addEventListener('click',()=>openSignupModal());

// V1.16: venue guest Wi-Fi. The password is intentionally public to site visitors.
// It is stored in Supabase, not in GitHub or browser storage.
const wifiBackdrop = $('wifiBackdrop');
let wifiReturnFocus = null;
async function fetchWifiDetails(){
  if (!db) throw new Error('Database is not connected.');
  const {data,error} = await db.from('vb_wifi_details').select('ssid,password').eq('id',true).maybeSingle();
  if (error) throw error;
  return {ssid:String(data?.ssid||''),password:String(data?.password||'')};
}
function closeWifiDialog(){
  wifiBackdrop.classList.add('hidden');
  document.body.classList.remove('signup-modal-open');
  setPageInert(false);
  (wifiReturnFocus?.isConnected ? wifiReturnFocus : $('openWifi')).focus({preventScroll:true});
  wifiReturnFocus=null;
}
async function openWifiDialog(){
  if (!document.documentElement.classList.contains('rules-accepted')) return;
  wifiReturnFocus=document.activeElement;
  wifiBackdrop.classList.remove('hidden');
  document.body.classList.add('signup-modal-open');
  setPageInert(true);
  $('wifiSsid').textContent='Loading…';
  $('wifiPasswordDisplay').value='';
  $('copyWifiPassword').disabled=true;
  $('wifiStatus').textContent='';
  $('closeWifi').focus({preventScroll:true});
  try {
    const wifi=await fetchWifiDetails();
    if(wifiBackdrop.classList.contains('hidden')) return;
    $('wifiSsid').textContent=wifi.ssid||'Not configured yet';
    $('wifiPasswordDisplay').value=wifi.password;
    $('copyWifiPassword').disabled=!wifi.password;
    $('wifiStatus').textContent=wifi.ssid ? (wifi.password?'Tap Copy password to paste it into Wi-Fi settings.':'No password required for this network.') : 'Ask an organizer to configure guest Wi-Fi in Admin Controls.';
  } catch(error){
    $('wifiSsid').textContent='Unavailable';
    $('wifiStatus').textContent=explain(error);
  }
}
$('openWifi').addEventListener('click',()=>void openWifiDialog());
$('closeWifi').addEventListener('click',closeWifiDialog);
wifiBackdrop.addEventListener('click',e=>{if(e.target===wifiBackdrop)closeWifiDialog();});
$('copyWifiPassword').addEventListener('click',async()=>{
  const field=$('wifiPasswordDisplay'), password=field.value;
  if(!password) return;
  try { await navigator.clipboard.writeText(password); $('wifiStatus').textContent='Password copied! Paste it into your Wi-Fi settings.'; }
  catch (_) { field.focus();field.select();field.setSelectionRange(0,password.length);$('wifiStatus').textContent='Select Copy from the highlighted password to copy it manually.'; }
});
$('saveWifiDetails').addEventListener('click',async()=>{
  if(!admin||saving)return;
  const ssid=$('adminWifiSsid').value.trim(),pass=$('adminWifiPassword').value;
  if(ssid.length>64||pass.length>128||(!ssid&&pass)) { message('adminWifiStatus','Enter a network name (up to 64 characters) and a password (up to 128 characters), or clear both.',true);return; }
  const result=await runAdmin(()=>rpc('vb_admin_save_wifi',{p_ssid:ssid,p_password:pass}),'Guest Wi-Fi details saved. Visible to anyone who opens the Wi-Fi popup.');
  if(result)message('adminWifiStatus','Wi-Fi saved. Use the button at the top to test copying the password.');
});
async function loadWifiForAdmin(){
  if(!admin)return;
  try {
    const wifi=await fetchWifiDetails();
    $('adminWifiSsid').value=wifi.ssid;
    $('adminWifiPassword').value=wifi.password;
    message('adminWifiStatus','Wi-Fi details loaded. These credentials are public to visitors.');
  } catch(error) { message('adminWifiStatus','Could not load Wi-Fi: '+explain(error),true); }
}
// One accessible focus boundary for open popups. The welcome gate has its own trap.
function setPageInert(value){
  for(const el of [document.querySelector('.topbar'),$('mainContent'),document.querySelector('.site-footer')]) if(el)el.inert=value;
}
function activeModal(){
  if(!signupResultOverlay.classList.contains('hidden'))return {root:signupResultOverlay,close:dismissSignupToast};
  if(!wifiBackdrop.classList.contains('hidden'))return {root:wifiBackdrop,close:closeWifiDialog};
  if(!queuePinBackdrop.classList.contains('hidden'))return {root:queuePinBackdrop,close:closeQueuePin};
  if(activeQuickDialog)return {root:activeQuickDialog,close:closeQuickDialog};
  if(!signupBackdrop.classList.contains('hidden'))return {root:signupBackdrop,close:closeSignupModal};
  return null;
}
document.addEventListener('keydown',event=>{
  if(!document.documentElement.classList.contains('rules-accepted'))return;
  const modal=activeModal();if(!modal)return;
  if(event.key==='Escape'){event.preventDefault();event.stopImmediatePropagation();modal.close();return;}
  if(event.key!=='Tab')return;
  const focusable=[...modal.root.querySelectorAll('a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex="0"]')].filter(node=>!node.closest('.hidden,[hidden]') && node.getClientRects().length);
  if(!focusable.length){event.preventDefault();modal.root.querySelector('[role="dialog"]')?.focus();return;}
  const first=focusable[0],last=focusable.at(-1);
  if(event.shiftKey && (document.activeElement===first || !modal.root.contains(document.activeElement))){event.preventDefault();event.stopImmediatePropagation();last.focus();}
  else if(!event.shiftKey && (document.activeElement===last || !modal.root.contains(document.activeElement))){event.preventDefault();event.stopImmediatePropagation();first.focus();}
},true);

// V1.12: My Signups and My Team Alerts are on-demand dialogs.
// Existing elements and handlers are preserved so live updates continue to populate them.
let activeQuickDialog = null;
let quickPreviousFocus = null;
function closeQuickDialog(){
  if (!activeQuickDialog) return;
  activeQuickDialog.classList.add('hidden');
  activeQuickDialog = null;
  document.body.classList.remove('signup-modal-open');
  for (const el of [document.querySelector('.topbar'),$('mainContent'),document.querySelector('.site-footer')]) if (el) el.inert=false;
  const target = quickPreviousFocus?.isConnected ? quickPreviousFocus : $('openSignup');
  quickPreviousFocus = null;
  target?.focus?.({preventScroll:true});
}
function openQuickDialog(id,trigger=null){
  if (!document.documentElement.classList.contains('rules-accepted')) return;
  const backdrop = $(id);
  if (!backdrop || activeQuickDialog===backdrop) return;
  if (activeQuickDialog) closeQuickDialog();
  quickPreviousFocus = trigger || document.activeElement;
  activeQuickDialog = backdrop;
  backdrop.classList.remove('hidden');
  document.body.classList.add('signup-modal-open');
  for (const el of [document.querySelector('.topbar'),$('mainContent'),document.querySelector('.site-footer')]) if (el) el.inert=true;
  backdrop.querySelector('.quick-close')?.focus({preventScroll:true});
}
$('openMySignups').addEventListener('click',()=>openQuickDialog('mySignupsBackdrop'));
$('openTeamAlerts').addEventListener('click',()=>openQuickDialog('teamAlertsBackdrop'));
$('closeMySignups').addEventListener('click',closeQuickDialog);
$('closeTeamAlerts').addEventListener('click',closeQuickDialog);
$('openActiveTeams').addEventListener('click',event=>openQuickDialog('activeTeamsBackdrop',event.currentTarget));
$('closeActiveTeams').addEventListener('click',closeQuickDialog);
$('openApprovalQueue').addEventListener('click',()=>{if(admin){openQuickDialog('approvalQueueBackdrop');void refreshSignupReviews();}});
$('closeApprovalQueue').addEventListener('click',closeQuickDialog);
$('approvalNotice').addEventListener('click',()=>{openQuickDialog('mySignupsBackdrop');$('approvalNotice').classList.add('hidden');void refreshSignupReviews();});
for (const id of ['mySignupsBackdrop','teamAlertsBackdrop','approvalQueueBackdrop','activeTeamsBackdrop']) {
  $(id).addEventListener('click',event=>{if(event.target===$(id))closeQuickDialog();});
}
document.addEventListener('keydown',event=>{
  if (!activeQuickDialog) return;
  if (event.key==='Escape'){event.preventDefault();closeQuickDialog();return;}
  if (event.key!=='Tab') return;
  const focusable=[...activeQuickDialog.querySelectorAll('a[href],button:not([disabled]):not(.hidden),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex="0"]')]
    .filter(el=>!el.closest('.hidden') && el.getClientRects().length);
  const first=focusable[0],last=focusable.at(-1);
  if (!first) return;
  if (event.shiftKey && document.activeElement===first){event.preventDefault();last.focus();}
  else if (!event.shiftKey && document.activeElement===last){event.preventDefault();first.focus();}
});

$('courtGrid').addEventListener('click',event=>{
  const join=event.target.closest('button[data-join-team]');
  if (join) openSignupModal(join.dataset.joinTeam);
});
// V1.29: each added player has independent, explicitly labeled text fields.
let groupFieldSequence=1;
$('addMorePlayers').addEventListener('click',()=>{
  const n=$('groupPlayerRows').children.length;
  if(n>=Math.min(groupCapacity(),50)||groupSubmitting)return;
  const i=++groupFieldSequence;
  const row=document.createElement('div');row.className='v128-name-row';
  row.innerHTML=`<span class="v128-row-number"></span><label for="groupFirst${i}">First name<input id="groupFirst${i}" name="groupFirst${i}" type="text" inputmode="text" class="v128-first" maxlength="45" placeholder="First name" autocomplete="off" autocorrect="off" spellcheck="false" autocapitalize="words" required></label><label for="groupInitial${i}">Last initial<input id="groupInitial${i}" name="groupInitial${i}" type="text" inputmode="text" class="v128-initial" maxlength="1" placeholder="R" autocomplete="off" autocorrect="off" spellcheck="false" autocapitalize="characters" required></label><button class="secondary small v128-remove" type="button" aria-label="Remove player">✕</button>`;
  $('groupPlayerRows').append(row);clearReviewPrompt();syncGroupSignup();
  row.querySelector('.v128-first').focus({preventScroll:true});
  row.scrollIntoView({block:'nearest'});
});
$('groupPlayerRows').addEventListener('click',event=>{
  const b=event.target.closest('.v128-remove');if(!b)return;
  b.closest('.v128-name-row').remove();clearReviewPrompt();syncGroupSignup();
});
// Sanitize after the native edit, never cancel keyboard or IME events.
function cleanSignupInput(event){
  const input=event.target;
  if(!input.matches?.('.v128-first,.v128-initial')||event.isComposing)return;
  const raw=input.value;
  const start=input.selectionStart;
  const clean=value=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^A-Za-z]/g,'');
  const initial=input.classList.contains('v128-initial');
  const value=initial?clean(raw).toUpperCase().slice(0,1):clean(raw).slice(0,45);
  if(raw!==value){
    input.value=value;
    if(start!==null){const caret=Math.min(value.length,clean(raw.slice(0,start)).length);try{input.setSelectionRange(caret,caret);}catch(_){}}
  }
  if(input.closest('#groupPlayerRows')&&!$('duplicateReviewPrompt').classList.contains('hidden'))clearReviewPrompt();
}
document.addEventListener('input',cleanSignupInput);
document.addEventListener('compositionend',cleanSignupInput);
$('teamChoice').addEventListener('change',()=>{clearReviewPrompt();syncGroupSignup();});
$('cancelDuplicateReview').addEventListener('click',()=>{clearReviewPrompt();$('playerName').focus();});
$('requestDuplicateReview').addEventListener('click',()=>void submitGroupSignup(true));
$('refreshDuplicateReviews').addEventListener('click',()=>void refreshSignupReviews());
$('closeSignup').addEventListener('click',closeSignupModal);
signupBackdrop.addEventListener('click',event=>{
  if (event.target===signupBackdrop) closeSignupModal();
});
// V1.29: rely on the shared visible-field modal keyboard handler.

// V1.28: structured player names and private review receipts.
const REVIEW_STORAGE='vb-private-review-v128';
let signupReviewReceipts={};
try{signupReviewReceipts=JSON.parse(localStorage.getItem(REVIEW_STORAGE)||'{}')||{};}catch(_){}
let reviewRefreshBusy=false,groupSubmitting=false;
const reviewSelection=new Map();let approvalRows=[];
function groupCapacity(){const t=teamById($('teamChoice').value);return t?Math.max(0,maxTeamSize-teamCount(t)):maxTeamSize;}
function syncGroupSignup(){
  const host=$('groupPlayerRows');if(!host)return;
  const n=host.children.length,cap=groupCapacity();
  [...host.children].forEach((row,i)=>{row.querySelector('.v128-row-number').textContent=i+1;const b=row.querySelector('.v128-remove');if(b)b.setAttribute('aria-label','Remove player '+(i+1));});
  $('groupCapacity').textContent=n+' player'+(n===1?'':'s')+' · '+cap+' open spot'+(cap===1?'':'s');
  $('addMorePlayers').disabled=groupSubmitting||!db||n>=Math.min(cap,50);
  $('signupSubmit').textContent=n===1?'Sign up player':'Sign up '+n+' players';
  $('signupSubmit').disabled=groupSubmitting||!db;
}
function clearReviewPrompt(){signupBackdrop.classList.remove('v137-restriction-view');const prompt=$('duplicateReviewPrompt');prompt.classList.add('hidden');delete prompt.dataset.reason;$('browserRestrictionRules').classList.add('hidden');$('duplicateReviewMatches').replaceChildren();}
function realPlayerName(first,initial){
  first=String(first||'').trim().normalize('NFC');initial=String(initial||'').trim().normalize('NFC').toUpperCase();
  if(!/^[A-Za-z]+$/.test(first)||first.length>45||!/^[A-Z]$/.test(initial))
    throw new Error('Enter a real first name and exactly one last initial for every player (example: Alex R). Use A–Z letters only.');
  return validName(first+' '+initial);
}
function resetGroupSignup(){
  $('playerName').value='';$('playerInitial').value='';
  [...$('groupPlayerRows').children].slice(1).forEach(row=>row.remove());clearReviewPrompt();syncGroupSignup();
}
function renderReviewReceipts(){
  const host=$('mySignupReviews');if(!host)return;
  const labels={approved:'Approved — check your team',partial:'Partially approved',rejected:'Not approved',expired:'Request expired — you can sign up again',cancelled:'Cancelled',missing:'Request not found — ask an admin before retrying'};
  host.innerHTML=Object.values(signupReviewReceipts).map(r=>`<div class="v128-review-receipt"><strong>${safe((r.names||[]).join(', '))}${r.kind==='sub'?' · SUB':''}</strong><div class="hint">${safe(r.teamName)} · ${safe(r.state==='expired'&&r.expiredReason==='team_unavailable'?'Team no longer available — choose another team':labels[r.state]||'Awaiting admin approval — no spot reserved')}</div>${r.state==='partial'?`<p>Approved: ${safe(r.approvedNames.join(', '))}<br>Not approved: ${safe(r.declinedNames.join(', '))}</p>`:''}${r.secret&&r.state==='pending'?`<button type="button" class="secondary small" data-cancel-review="${safe(r.id)}">Cancel request</button>`:''}${['approved','partial','rejected','expired','missing','cancelled'].includes(r.state)?`<button type="button" class="secondary small" data-dismiss-review="${safe(r.id)}">Dismiss</button>`:''}</div>`).join('');
}
$('mySignupReviews').addEventListener('click',async event=>{
  const c=event.target.closest('[data-cancel-review]');
  if(c){const r=signupReviewReceipts[c.dataset.cancelReview];if(!r?.secret||!confirm('Cancel this pending request? You can submit another signup.'))return;
    c.disabled=true;try{const result=await rpc('vb_cancel_signup_review_v133',{p_id:r.id,p_secret:r.secret});if(result.state==='cancelled'||result.state==='expired'||result.state==='rejected'){r.state=result.state;delete r.tokens;delete r.secret;storeOwned(REVIEW_STORAGE,signupReviewReceipts);renderReviewReceipts();}else{await refreshSignupReviews();}}catch(e){alert(publicSignupFailure(e));}finally{c.disabled=false;}return;}
  const b=event.target.closest('[data-dismiss-review]');if(!b)return;
  delete signupReviewReceipts[b.dataset.dismissReview];storeOwned(REVIEW_STORAGE,signupReviewReceipts);renderReviewReceipts();
});
function acceptReviewIds(receipt,ids,indices=null){
  if(!Array.isArray(ids)||!receipt.tokens)return false;
  const selected=Array.isArray(indices)?indices:receipt.tokens.map((_,i)=>i);
  if(ids.length!==selected.length||!ids.length||new Set(selected).size!==selected.length||selected.some(i=>!Number.isInteger(i)||i<0||i>=receipt.tokens.length))return false;
  const isSub=receipt.kind==='sub';const owned=isSub?ownedSubs:ownedPlayers;
  ids.forEach((id,i)=>{owned[id]=receipt.tokens[selected[i]];});
  if(!storeOwned(isSub?OWNED_SUBS_KEY:OWNED_PLAYERS_KEY,owned))return false;
  receipt.state=selected.length===receipt.tokens.length?'approved':'partial';
  if(receipt.state==='partial'){receipt.approvedNames=selected.map(i=>receipt.names[i]);receipt.declinedNames=receipt.names.filter((_,i)=>!selected.includes(i));}
  delete receipt.tokens;delete receipt.secret;return true;
}
function notifyReviewDecision(r){
  const msg=r.state==='partial'?`Partially approved: ${r.approvedNames.join(', ')}. Not approved: ${r.declinedNames.join(', ')}.`:`${(r.names||[]).join(', ')}: ${r.state==='approved'?'Signup approved':r.state==='rejected'?'Signup not approved':r.expiredReason==='team_unavailable'?'Team no longer available — sign up again':'Request expired — sign up again'}.`;
  $('approvalNotice').textContent=msg+' Tap to view My Signups.';$('approvalNotice').classList.remove('hidden');
  if(notificationsEnabled&&'Notification' in window&&Notification.permission==='granted'){try{new Notification('Volleyball signup update',{body:msg});}catch(_){}}
}
function updateApprovalSelection(card){
 const row=approvalRows.find(r=>r.id===card.dataset.reviewId);if(!row)return;
 const selected=[...card.querySelectorAll('[data-review-index]:checked')].map(c=>Number(c.dataset.reviewIndex));reviewSelection.set(row.id,selected);
 const free=row.team_status==='waiting'?Math.max(0,Number(row.capacity)-Number(row.occupied)):0;
 const b=card.querySelector('[data-action="approveSignupReview"]');b.disabled=!selected.length||selected.length>free;b.textContent=`Approve ${selected.length} of ${row.names.length}`;
 card.querySelector('.v133-selection-hint').textContent=selected.length>free?'Not enough open spots for the selected players.':selected.length<row.names.length?'Unselected players will be declined.':'All selected players will join if still eligible.';
}
function renderApprovalQueue(rows){
 approvalRows=rows;const ids=new Set(rows.map(r=>r.id));for(const id of reviewSelection.keys())if(!ids.has(id))reviewSelection.delete(id);
 $('duplicateReviewCount').textContent=rows.length;$('approvalTopCount').textContent=rows.length;$('openApprovalQueue').classList.toggle('has-pending',rows.length>0);
 $('openApprovalQueue').setAttribute('aria-label',`Signup approvals, ${rows.length} pending`);
 const host=$('duplicateReviewList');const focused=document.activeElement;const focusId=focused?.dataset?.reviewIndex;const focusRow=focused?.closest('[data-review-id]')?.dataset.reviewId;
 host.innerHTML=rows.length?rows.map(r=>{const free=r.team_status==='waiting'?Math.max(0,Number(r.capacity)-Number(r.occupied)):0;const chosen=reviewSelection.get(r.id)??r.names.map((_,i)=>i);
 return `<article class="v128-admin-card" data-review-id="${safe(r.id)}"><strong>${safe(r.names.join(', '))}</strong><div class="hint">${safe(r.team_name)} · browser ${safe(r.browser)}${r.restricted?' · APPROVAL REQUIRED':''}</div><div class="v133-capacity ${free===0?'is-full':''}">${r.team_status==='waiting'?`${safe(r.occupied)}/${safe(r.capacity)} occupied · ${free} open spot${free===1?'':'s'}`:'Team no longer available'} · no spots reserved</div><div class="v128-match-list">${(r.conflicts||[]).map(m=>m.reason==='browser'?'<div class="v130-review-reason">Browser requires admin approval for team signups.</div>':`<div>${safe(m.name)} ↔ ${safe(m.match)} (${safe(m.team)})</div>`).join('')}</div><div class="v133-players">${r.names.map((name,i)=>`<label><input type="checkbox" data-review-index="${i}" ${chosen.includes(i)?'checked':''}> ${safe(name)}</label>`).join('')}</div><p class="hint v133-selection-hint"></p><div class="actions"><button class="primary small" data-action="approveSignupReview" data-id="${safe(r.id)}">Approve selected</button><button class="danger small" data-action="rejectSignupReview" data-id="${safe(r.id)}">Reject all</button><button class="secondary small" data-action="banSignupReview" data-id="${safe(r.id)}">Reject + ban browser</button><button class="secondary small v130-soft-button" data-action="${r.restricted?'removeSoftRequest':'softRequest'}" data-id="${safe(r.id)}">${r.restricted?'Remove Approval Requirement':'Require Browser Approval'}</button></div></article>`;}).join(''):'<p class="hint">No pending signup requests.</p>';
 host.querySelectorAll('[data-review-id]').forEach(updateApprovalSelection);
 if(focusRow&&focusId!==undefined){[...host.querySelectorAll('[data-review-id]')].find(c=>c.dataset.reviewId===focusRow)?.querySelector(`[data-review-index="${focusId}"]`)?.focus({preventScroll:true});}
}
$('duplicateReviewList').addEventListener('change',e=>{if(e.target.matches('[data-review-index]'))updateApprovalSelection(e.target.closest('[data-review-id]'));});
const ruleTitles={sub_distance:'Substitute queue-distance rule',sub_registered:'Substitute must already be registered',sub_optout:'Player opted out of outside nominations',pending:'Existing pending approval',blocked:'Browser or name blocked',name_content:'Name content check',name_format:'Name format check',closed:'Registration closed',paused:'Queue paused',stale:'Queue changed / team unavailable',ownership:'Signup ownership check',pin:'Court PIN rejected',bell_cooldown:'Bell cooldown',bell_disabled:'Bell disabled'};
function ruleNotice(rule,recorded){return ['sub_distance','sub_registered'].includes(rule)?'Substitute eligibility blocked. '+(recorded?'Admin review requested. ':'An alert could not be recorded; ask an admin. ')+ 'If approved, retry the same player on this device within 5 minutes. No spot reserved.':(ruleTitles[rule]||'Signup restriction')+'. Registration was not completed. Correct the issue or ask an admin to review.';}
function reportBlockedAction(kind,error,team=null,name=''){
 const m=String(error?.message||error||'');const code=String(error?.code||'');
 if(/duplicate|already signed up|already registered|team (is )?full|not enough spots|capacity/i.test(m)&&!/pending approval/i.test(m))return;
 let rule=code==='stale_queue'||/queue changed|first team changed|no longer waiting|unavailable team/i.test(m)?'stale':/pending approval request/i.test(m)?'pending':/profanity|offensive slur/i.test(m)?'name_content':/first name|last initial|name between|invalid name/i.test(m)?'name_format':/court pin|incorrect pin|invalid pin|four digits/i.test(m)?'pin':/cooldown|already rang|wait .*second/i.test(m)?'bell_cooldown':/bell.*disabled/i.test(m)?'bell_disabled':/registrations? (is |are )?(closed|ended)|signups? (is |are )?closed|registration.*closed/i.test(m)?'closed':/admin work in|paused|maintenance/i.test(m)?'paused':/private.*token|permission denied|original signup device|not authorized/i.test(m)?'ownership':/disabled substitute nominations|opt.out/i.test(m)?'sub_optout':/blocked|banned/i.test(m)?'blocked':null;
 if(!db||!rule)return;
 try{void rpc('vb_report_rule_v145',{p_rule:rule,p_kind:kind,p_team:team||null,p_device:getDeviceId(),p_name:rule==='pin'||rule==='ownership'?'':name}).catch(()=>{});}catch(_){}
}
function renderRuleAlerts(rows){
 const pending=rows.filter(r=>!r.decision).length;
 $('ruleAlertCount').textContent=pending;
 const count=approvalRows.length+Number($('nameAlertCount').textContent||0)+pending;
 $('approvalTopCount').textContent=count;$('openApprovalQueue').classList.toggle('has-pending',count>0);$('openApprovalQueue').setAttribute('aria-label',`Admin reviews: ${count} open`);
 $('ruleAlertList').innerHTML=rows.map(r=>`<article class="v128-admin-card"><strong>${safe(ruleTitles[r.rule]||'Signup rule')}${r.name?' · '+safe(r.name):''}</strong><p class="hint">${r.origin==='server'?'Server-confirmed block':'Browser-reported block (unverified)'} · ${safe(r.kind)}<br>Requested team: ${safe(r.team_name)}${r.source_team?' · Original team: '+safe(r.source_team):''}<br>Browser ${safe(r.browser)} · ${safe(new Date(r.created_at).toLocaleString())} · ${safe(r.attempts)} attempt(s)</p><p>${r.decision==='allow'?'Exception approved — retry on the same browser within five minutes.':r.can_allow?'No spot reserved. Allow this exact substitute request once, or dismiss.':'No override for this rule. '+(r.rule==='blocked'?'Manage bans in Browser & Name Restrictions.':r.rule==='pending'?'Resolve the original request in Signup approval queue.':r.rule==='sub_optout'?'Only the original player can change this preference.':['closed','paused','bell_disabled','pin'].includes(r.rule)?'Review Restrictions & Safety.':'Correct the registration or review the underlying issue.')}</p><div class="actions">${r.decision==='allow'?button('Revoke exception','ruleRevoke',r.id):`${r.can_allow?button('Allow once','ruleAllow',r.id,'primary'):''}${button('Dismiss','ruleDismiss',r.id)}${r.rule==='blocked'?button('Open browser & name restrictions','ruleOpenBans',r.id):['closed','paused','bell_disabled','pin'].includes(r.rule)?button('Open Restrictions & Safety','ruleOpenSafety',r.id):''}`}</div></article>`).join('')||'<p class="hint">No open rule alerts.</p>';
}
function renderNameAlerts(rows){
 const host=$('nameAlertList');
 $('nameAlertCount').textContent=rows.length;
 const count=approvalRows.length+rows.length+Number($('ruleAlertCount').textContent||0);
 $('approvalTopCount').textContent=count;
 $('openApprovalQueue').classList.toggle('has-pending',count>0);
 $('openApprovalQueue').setAttribute('aria-label',`Admin reviews: ${count} open`);
 const date=v=>v?new Date(v).toLocaleString():'Unknown';
 host.innerHTML=rows.map(r=>`<article class="v128-admin-card"><strong>${safe(r.name)} ↔ ${safe(r.matched_name)}</strong><p class="hint"><strong>${r.match_reason==='same_first_different_initial'?'Same first name — different last initial':'Similar-name match'}</strong></p><p class="hint">New signup: ${safe(r.team)} · ${safe(date(r.created_at))}<br>Matching signup: ${safe(r.matched_team)} · ${safe(date(r.matched_created_at))}</p><p>Browser ${safe(r.browser)} ↔ ${safe(r.matched_browser||'Unknown')}<br><strong>${r.browser_match==='same'?'Same recorded browser':r.browser_match==='different'?'Different recorded browsers':'Browser comparison unavailable'}</strong></p><p class="hint">${r.active?'New signup is still active.':'New signup is no longer active.'} Matching names or shared browsers are not proof of abuse.</p><div class="actions">${r.browser&&r.matched_browser?`<button type="button" class="primary small" data-action="nameAlertTrust" data-id="${safe(r.id)}">Trust match — remember</button>`:'<p class="hint">Both browser codes are required to save trust.</p>'}<button type="button" class="secondary small" data-action="nameAlertDismiss" data-id="${safe(r.id)}">Dismiss this time only</button><button class="secondary small" data-action="nameAlertApproval" data-id="${safe(r.id)}">Require future approval</button><button class="danger small" data-action="nameAlertBan" data-id="${safe(r.id)}">Ban new signup browser</button></div></article>`).join('')||'<p class="hint">No open name alerts.</p>';
}
function renderTrustedNameMatches(rows){
 $('trustedNameCount').textContent=String(rows.length);
 $('trustedNameList').innerHTML=rows.map(r=>`<article class="v128-admin-card"><strong>${safe(r.name_a)} ↔ ${safe(r.name_b)}</strong><p class="hint">${safe(r.name_a)} · Browser ${safe(r.browser_a)}<br>${safe(r.name_b)} · Browser ${safe(r.browser_b)}<br>${r.same_browser?'Same recorded browser':'Different recorded browsers'} · Saved ${safe(new Date(r.approved_at).toLocaleString())}</p><button type="button" class="secondary small" data-action="nameTrustRevoke" data-id="${safe(r.id)}">Revoke trust</button></article>`).join('')||'<p class="hint">No trusted matches saved. Use Trust match — remember in Reviews.</p>';
}
async function refreshTrustedNameMatches(){
 if(!db||!admin)return;
 try{const rows=await rpc('vb_admin_trusted_name_matches_v146',{});if(admin){renderTrustedNameMatches(rows||[]);$('trustedNameStatus').textContent='';}}
 catch(e){if(admin){$('trustedNameList').replaceChildren();$('trustedNameCount').textContent='—';$('trustedNameStatus').textContent='Saved matches unavailable: '+publicSignupFailure(e);}}
}
async function refreshSignupReviews(){
  if(!db||reviewRefreshBusy||document.hidden)return;reviewRefreshBusy=true;
  try{
    const receipts=Object.values(signupReviewReceipts).filter(r=>r.secret);
    if(receipts.length){
      const results=await rpc('vb_signup_review_status_v128',{p_requests:receipts.map(r=>({id:r.id,secret:r.secret}))});
      for(const row of results||[]){
        const r=signupReviewReceipts[row.id];if(!r)continue;
        if(row.state==='approved'){if(acceptReviewIds(r,row.ids,row.approved_indices)){if(r.kind!=='sub')setFollow(r.teamId);scheduleRefresh(0);notifyReviewDecision(r);}}
        else{const previous=r.state;r.state=row.state;if(row.expired_reason)r.expiredReason=row.expired_reason;if(['rejected','expired','missing','cancelled'].includes(row.state)){delete r.tokens;delete r.secret;if(previous!==row.state&&['rejected','expired'].includes(row.state))notifyReviewDecision(r);}}
      }
      storeOwned(REVIEW_STORAGE,signupReviewReceipts);renderReviewReceipts();renderMySignups();
    }
    if(admin){
      const [data,soft]=await Promise.all([rpc('vb_admin_signup_reviews_v128',{}),rpc('vb_admin_browser_approval_v130',{})]);if(!admin)return;
      adminSoftSignups=new Map((soft?.signups||[]).map(r=>[`${r.kind}:${r.id}`,r]));
      $('browserApprovalList').innerHTML=(soft?.restrictions||[]).map(r=>`<article class="v128-admin-card"><strong>Browser ${safe(r.browser)} · Approval required</strong><p class="hint">Associated with ${safe(r.source_name)}. ${ruleOverrides.browser?'Temporarily suspended by the global override.':'Future regular signups require review.'}</p><button type="button" class="secondary small" data-action="removeSoftRestriction" data-id="${safe(r.key)}">Remove approval requirement</button></article>`).join('')||'<p class="hint">No approval-only browser restrictions.</p>';
      renderAdmin();
      renderApprovalQueue(data?.pending||[]);
      try{const alerts=await rpc('vb_admin_name_alerts_v144',{});if(admin)renderNameAlerts(alerts||[]);}catch(e){if(admin)$('nameAlertList').textContent='Name alerts unavailable: '+publicSignupFailure(e);}
      try{const alerts=await rpc('vb_admin_rule_alerts_v145',{});if(admin)renderRuleAlerts(alerts||[]);}catch(e){if(admin)$('ruleAlertList').textContent='Rule alerts unavailable: '+publicSignupFailure(e);}
      await refreshTrustedNameMatches();
      if(!admin)return;
      if($('approvalQueueStatus').textContent.startsWith('Review unavailable:'))$('approvalQueueStatus').textContent='';
      $('duplicateReviewBans').innerHTML=(data?.blocks||[]).map(r=>`<div class="v128-admin-card">Browser ${safe(r.browser)} <button class="secondary small" data-action="unbanSignupReview" data-id="${safe(r.key)}">Unban</button></div>`).join('')||'<p class="hint">No review-related browser bans.</p>';
    }
  }catch(error){if(admin){$('approvalQueueStatus').textContent='Review unavailable: '+publicSignupFailure(error);}}
  finally{reviewRefreshBusy=false;}
}
renderReviewReceipts();
$('openMySignups').addEventListener('click',()=>void refreshSignupReviews());
async function submitGroupSignup(confirmReview=false){
  if(groupSubmitting||!signupResultOverlay.classList.contains('hidden'))return;
  if(!db){displaySignupFailure(new Error('Registration is unavailable. Contact an admin.'));return;}
  const selectedTeam=$('teamChoice').value;let names;
  const browserReview=confirmReview && $('duplicateReviewPrompt').dataset.reason==='browser';
  try{
    if(registrationClosed)throw new Error('Registrations have ended for today.');
    if(!selectedTeam)throw new Error('Select a team first.');
    names=[...$('groupPlayerRows').children].map(row=>realPlayerName(row.querySelector('.v128-first').value,row.querySelector('.v128-initial').value));
    if(new Set(names.map(normalizedPlayerName)).size!==names.length)throw new Error('The list contains duplicate player names.');
    const selected=teamById(selectedTeam);
    if(!selected||selected.status!=='waiting')throw new Error('That team is no longer waiting. Choose another team.');
    if(teamCount(selected)+names.length>maxTeamSize)throw new Error('Not enough spots available for this group.');
  }catch(error){const candidate=[...$('groupPlayerRows').children].map(row=>(row.querySelector('.v128-first').value.trim()+' '+row.querySelector('.v128-initial').value.trim()).trim()).join(', ');reportBlockedAction('player',error,selectedTeam,candidate);displaySignupFailure(error);return;}
  groupSubmitting=true;syncGroupSignup();$('requestDuplicateReview').disabled=true;
  let receipt;
  try{
    const registrations=names.map(name=>({name,token:privateToken(),device_token:getDeviceId()}));
    receipt={id:privateToken(),secret:privateToken(),teamId:selectedTeam,teamName:teamById(selectedTeam)?.name||'Selected team',names,tokens:registrations.map(x=>x.token),state:'pending'};
    signupReviewReceipts[receipt.id]=receipt;
    if(!storeOwned(REVIEW_STORAGE,signupReviewReceipts)||!storeOwned(OWNED_PLAYERS_KEY,ownedPlayers))throw new Error('Enable browser storage to save your private signup receipt.');
    const result=await rpc('vb_signup_group_v145',{p_team:selectedTeam,p_registrations:registrations,p_request_id:receipt.id,p_secret:receipt.secret,p_confirm_review:confirmReview});
    if(result?.state==='blocked_rule'){delete signupReviewReceipts[receipt.id];storeOwned(REVIEW_STORAGE,signupReviewReceipts);displaySignupFailure(new Error(ruleNotice(result.rule,result.alert_recorded)));return;}
    if(result?.state==='review_required'){
      delete signupReviewReceipts[receipt.id];storeOwned(REVIEW_STORAGE,signupReviewReceipts);
      const conflicts=result.conflicts||[];const restricted=conflicts.some(m=>m.reason==='browser');
      const duplicates=conflicts.filter(m=>m.reason!=='browser');
      if(duplicates.some(m=>m.exact===true || m.exact==='true' || normalizedPlayerName(String(m.name||''))===normalizedPlayerName(String(m.match||'')))){clearReviewPrompt();displaySignupFailure(new Error('That name is already registered. Duplicate names cannot be approved.'));return;}
      $('duplicateReviewPrompt').dataset.reason=restricted?'browser':'duplicate';
      $('browserRestrictionRules').classList.toggle('hidden',!restricted);
      $('reviewPromptTitle').textContent=restricted?BROWSER_APPROVAL_TITLE:'⚠ Possible duplicate signup';
      $('reviewPromptText').textContent=restricted?BROWSER_APPROVAL_MESSAGE:'If everyone is a different person, request admin approval. No team spots are reserved while waiting.';
      const matchRows=duplicates.map(m=>`<div class="v128-match-list"><strong>${safe(m.name)}</strong> resembles ${safe(m.match)} · ${safe(m.team)}</div>`).join('');
      $('duplicateReviewMatches').innerHTML=restricted&&duplicates.length?`<details class="v137-conflict-details"><summary>⚠ Possible duplicate matches (${duplicates.length})</summary>${matchRows}</details>`:matchRows;
      if(restricted)document.activeElement?.blur();
      signupBackdrop.classList.toggle('v137-restriction-view',restricted);
      $('duplicateReviewPrompt').classList.remove('hidden');
      if(restricted){signupBackdrop.querySelector('.signup-modal').scrollTop=0;$('requestDuplicateReview').focus({preventScroll:true});}
      else{$('duplicateReviewPrompt').scrollIntoView({block:'nearest'});$('requestDuplicateReview').focus();}return;
    }
    if(result?.state==='pending'){
      resetGroupSignup();renderReviewReceipts();closeSignupModal();
      showSignupToast('pending','Approval requested',browserReview?BROWSER_APPROVAL_PENDING:'No team spots are reserved yet. Ask an admin to review your group, then check My Signups.');return;
    }
    if(result?.state==='expired'){receipt.state='expired';delete receipt.tokens;delete receipt.secret;storeOwned(REVIEW_STORAGE,signupReviewReceipts);renderReviewReceipts();throw new Error('That approval request expired. Choose an available team and sign up again.');}
    if(result?.state!=='approved'||!acceptReviewIds(receipt,result.ids))throw new Error('Check My Signups before trying again. Your private receipt can recover the registration.');
    delete signupReviewReceipts[receipt.id];storeOwned(REVIEW_STORAGE,signupReviewReceipts);
    setFollow(selectedTeam);resetGroupSignup();closeSignupModal();await load();
    showSignupToast('success','Registration successful!',names.length+' player'+(names.length===1?'':'s')+' registered for '+receipt.teamName+'!');
  }catch(error){
    if(receipt && error?.code && !/^PGRST0/.test(error.code)){delete signupReviewReceipts[receipt.id];storeOwned(REVIEW_STORAGE,signupReviewReceipts);}
    renderReviewReceipts();displaySignupFailure(error);
  }finally{groupSubmitting=false;syncGroupSignup();$('requestDuplicateReview').disabled=false;}
}
$('signupForm').addEventListener('submit',event=>{event.preventDefault();void submitGroupSignup(false);});
// Any device can nominate an eligible active roster player. The substitute
// receives a fresh, independent removal token; original signup ownership stays private.
// Opening and admin override exceptions still apply. Server must enforce eligibility.
$('courtGrid').addEventListener('change',event => {
  if (event.target.id === 'subOptIn') {
    subDraft.open = event.target.checked;
    renderPublic();
    if (subDraft.open) $('subPlayerChoice')?.focus();
  }
  if (event.target.id === 'subPlayerChoice') {
    subDraft.playerId=event.target.value;
    renderPublic();
    $('subPlayerChoice')?.focus({preventScroll:true});
  }
});
let subSubmitting=false;
$('courtGrid').addEventListener('submit',async event => {
  if (event.target.id !== 'subForm') return;
  event.preventDefault();if(subSubmitting)return;
  const submit=event.target.querySelector('button[type=submit]');
  const opening=openingTeamCount()<4;
  const joiningNew=subDraft.playerId==='__new__';
  const original=joiningNew ? null : players.find(player=>player.id===subDraft.playerId);
  let subName, token, sourceId=null;
  try {
    if (joiningNew) {
      subName=realPlayerName($('subNewName')?.value,$('subNewInitial')?.value);
      ensureUniquePlayerName(subName);
      token=privateToken();
    } else {
      if (!original) throw new Error('Choose a player from the active roster.');
      const waiting=sortTeams(teams.filter(t=>t.status==='waiting'));
      if (!eligibleRosterSub(original,waiting,opening,subRestrictionsDisabled) && !([2,3].includes(myTeamRank(original,waiting)) && (original.allow_sub_nominations_v141!==false||!!ownedPlayers[original.id]) && !subs.some(s=>s.source_player_id===original.id||normalizedPlayerName(s.name)===normalizedPlayerName(original.name)))) throw new Error('This player is not eligible to substitute under the current rules.');
      subName=original.name;
      token=privateToken();
      sourceId=original.id;
    }
  } catch(error){reportBlockedAction('sub',error,subDraft.teamId,original?.name||(($('subNewName')?.value||'').trim()+' '+($('subNewInitial')?.value||'').trim()));message('subStatus',error.message,true);return;}
  submit.disabled=true;subSubmitting=true;let receipt;
  try {
    if (!storeOwned(OWNED_SUBS_KEY,ownedSubs)) throw new Error('Enable browser storage to register a removable sub spot.');
    if (registrationClosed) throw new Error('Substitute registration is closed for today.');
    const target=sortTeams(teams.filter(t=>t.status==='waiting'))[0];
    if(!target||target.id!==subDraft.teamId)throw new Error('The first team changed. Choose the new first team.');
    receipt={id:privateToken(),secret:privateToken(),teamId:target.id,teamName:target.name,names:[subName],tokens:[token],kind:'sub',state:'pending'};
    signupReviewReceipts[receipt.id]=receipt;
    if(!storeOwned(REVIEW_STORAGE,signupReviewReceipts))throw new Error('Enable browser storage to save the private substitute receipt.');
    const result=await rpc('vb_join_sub_v145',{p_team:target.id,p_name:subName,p_position:original?.preferred_position||'Flexible / Any',p_source:sourceId,p_token:token,p_device:getDeviceId(),p_request_id:receipt.id,p_secret:receipt.secret,p_owner_token:sourceId?ownedPlayers[sourceId]||null:null});
    if(result?.state==='blocked_rule'){delete signupReviewReceipts[receipt.id];storeOwned(REVIEW_STORAGE,signupReviewReceipts);message('subStatus',ruleNotice(result.rule,result.alert_recorded),true);showSignupToast(result.alert_recorded&&['sub_distance','sub_registered'].includes(result.rule)?'pending':'error','Substitute rule blocked',ruleNotice(result.rule,result.alert_recorded));return;}
    if(result?.state==='pending'){
      subDraft={open:false,playerId:'',teamId:null};renderPublic();renderReviewReceipts();
      showSignupToast('pending','Substitute approval requested',BROWSER_APPROVAL_PENDING);return;
    }
    if(result?.state!=='approved'||!acceptReviewIds(receipt,result.ids))throw new Error('Check My Signups before trying again. Your private receipt can recover the registration.');
    delete signupReviewReceipts[receipt.id];storeOwned(REVIEW_STORAGE,signupReviewReceipts);
    const stored=true;
    subDraft={open:false,playerId:'',teamId:null};
    await load();
    message('queueStatus',stored ? `${subName} joined the first team as a sub!` : `${subName} was added, but this device could not save the Leave Sub Spot token. Ask an admin for help if needed.`,!stored);
  } catch(error){
    if(receipt&&error?.code&&!/^PGRST0/.test(error.code)){delete signupReviewReceipts[receipt.id];storeOwned(REVIEW_STORAGE,signupReviewReceipts);}
    renderReviewReceipts();const detail=publicSignupFailure(error);if($('subStatus'))message('subStatus',detail,true);else message('queueStatus',detail,true);
  }
  finally{subSubmitting=false;submit.disabled=false;}
});

async function handleOwnLeave(event,source) {
  const btn = event.target.closest('button[data-leave-kind]');
  if (!btn || selfLeaving) return;
  // The in-queue controls only apply to the team whose roster displayed them.
  const statusId=source==='queue'?'queueStatus':'leaveStatus';
  const id = btn.dataset.leaveId;
  const isSub = btn.dataset.leaveKind === 'sub';
  const entry = isSub ? subs.find(x=>x.id===id) : players.find(x=>x.id===id);
  if (!entry) return;
  const authorization=isSub?subLeaveAuthorization(entry):null;
  const token=isSub?authorization?.token:ownedPlayers[id];
  if (!token) return;
  const prompt=isSub
    ? `Remove ${entry.name}'s substitute spot? Their original team signup will stay in place.`
    : `Remove ${entry.name} and leave their team? This cannot be undone except by signing up again if space is available.`;
  if (!confirm(prompt)) return;
  selfLeaving = true;
  btn.disabled = true;
  renderMySignups();
  try {
    let alreadyGone=false;
    if (isSub && authorization.kind==='linked') {
      alreadyGone=(await rpc('vb_leave_linked_sub_v140',{p_sub_id:id,p_player_token:token}))===false;
    } else {
      await rpc(isSub?'leave_my_sub':'leave_my_team',
        isSub?{sub_id:id,leave_token:token}:{player_id:id,leave_token:token});
    }
    delete (isSub?ownedSubs:ownedPlayers)[id];
    storeOwned(isSub?OWNED_SUBS_KEY:OWNED_PLAYERS_KEY,isSub?ownedSubs:ownedPlayers);
    if (!isSub) {
      // Leaving the original team also withdraws any active sub signup.
      subs.filter(sub=>sub.source_player_id===id).forEach(sub=>delete ownedSubs[sub.id]);
      storeOwned(OWNED_SUBS_KEY,ownedSubs);
      if (followedTeam === entry.team_id) setFollow('');
    }
    await load();
    message(statusId,alreadyGone?'That substitute spot is no longer active. Queue refreshed.':isSub?`${entry.name}'s substitute spot was removed. Original team signup unchanged.`:`${entry.name} was removed successfully.`);
  } catch(error) {
    reportBlockedAction('leave',error,entry.team_id);
    const detail=error?.code==='PGRST202' && isSub && authorization?.kind==='linked'
      ? 'Substitute withdrawal update is unavailable. Contact an admin.' : explain(error);
    message(statusId,detail,true);
  } finally {
    selfLeaving = false;
    if(btn.isConnected) btn.disabled=false;
    renderMySignups();
  }
}
$('mySignups').addEventListener('click',event=>{void handleOwnLeave(event,'popup');});
$('mySignups').addEventListener('change',async event=>{
  const input=event.target.closest('input[data-sub-preference]');if(!input)return;
  const id=input.dataset.subPreference, token=ownedPlayers[id], person=players.find(p=>p.id===id);
  if(!token||!person||subPreferenceBusy.has(id)) {renderMySignups();return;}
  const requested=input.checked;subPreferenceBusy.add(id);renderMySignups();
  try {
    const saved=await rpc('vb_set_sub_nominations_v141',{p_player:id,p_token:token,p_allow:requested});
    if(saved!==requested)throw new Error('Preference not confirmed. Refresh and try again.');
    const current=players.find(p=>p.id===id);if(current)current.allow_sub_nominations_v141=saved;
    renderPublic();
    message('leaveStatus',saved?'Other players can now nominate '+person.name+'.':'Other devices can no longer nominate '+person.name+'. Existing sub spots can still be withdrawn separately.');
    if(realtimeChannel&&realtimeConnected)void realtimeChannel.send({type:'broadcast',event:'queue_changed',payload:{refresh:true}}).catch(()=>{});
    scheduleRefresh(0);
  } catch(error){reportBlockedAction('preference',error,person.team_id);message('leaveStatus',publicSignupFailure(error),true);scheduleRefresh(0);}
  finally{subPreferenceBusy.delete(id);renderMySignups();}
});
$('courtGrid').addEventListener('click',event=>{void handleOwnLeave(event,'queue');});

// Expand/collapse is display-only; it never contacts Supabase or advances the queue.
$('courtGrid').addEventListener('click', event => {
  const toggle = event.target.closest('button[data-queue-toggle]');
  if (!toggle) return;
  showAllFollowingTeams = !showAllFollowingTeams;
  renderPublic();
  const replacement = $('courtGrid').querySelector('button[data-queue-toggle]');
  replacement?.focus({preventScroll:true});
});

// Queue controls require a verified admin account OR the 4-digit PIN.
// The code is never saved in browser storage, HTML or config.js.
const queuePinBackdrop=$('queuePinBackdrop');
let pendingQueueAction=null;
let pendingQueueSnapshot=null;
function queueRotationSnapshot(){
  return {p_revision:rotationRevision,p_session:sessionStartedAt,p_next:sortTeams(teams.filter(t=>t.status==='waiting'))[0]?.id??null,p_last:currentSessionHistory()[0]?.id!=null?String(currentSessionHistory()[0].id):null};
}
let queuePinReturnFocus=null;
function closeQueuePin(){
  queuePinBackdrop.classList.add('hidden');
  $('queuePinInput').value='';
  $('queuePinStatus').textContent='';
  const target=queuePinReturnFocus;
  pendingQueueAction=null;
  pendingQueueSnapshot=null;
  if (target?.isConnected) target.focus({preventScroll:true});
}
function openQueuePin(action,buttonElement){
  pendingQueueAction=action;
  pendingQueueSnapshot=queueRotationSnapshot();
  queuePinReturnFocus=buttonElement;
  $('queuePinTitle').textContent=action==='advance'?'PIN required · Next Team':'PIN required · Previous Team';
  $('queuePinExplanation').textContent='Enter the four-digit PIN set by your organizer. Your PIN is checked securely by Supabase.';
  $('queuePinStatus').textContent='';
  $('queuePinInput').value='';
  queuePinBackdrop.classList.remove('hidden');
  $('queuePinInput').focus({preventScroll:true});
}
$('queuePinClose').addEventListener('click',closeQueuePin);
queuePinBackdrop.addEventListener('click',e=>{if(e.target===queuePinBackdrop) closeQueuePin();});
document.addEventListener('keydown',e=>{
  if (queuePinBackdrop.classList.contains('hidden')) return;
  if(e.key==='Escape'){e.preventDefault();closeQueuePin();return;}
  if(e.key==='Tab'){
    const controls=[...queuePinBackdrop.querySelectorAll('button,input')];
    if(e.shiftKey && document.activeElement===controls[0]){e.preventDefault();controls.at(-1).focus();}
    else if(!e.shiftKey && document.activeElement===controls.at(-1)){e.preventDefault();controls[0].focus();}
  }
});
async function rotateQueue(action,pin=null,snapshot=queueRotationSnapshot()){
  if (!db || publicRotating || maintenancePaused) return;
  publicRotating=true;nextBell.paint();
  $('courtGrid').querySelectorAll('button[data-action]').forEach(button=>{button.disabled=true;});
  message('queueStatus',action==='advance'?'Advancing team…':'Restoring previous team…');
  try {
    const result=await rpc('vb_rotate_queue_v135',{p_direction:action==='advance'?'next':'previous',p_pin:admin?null:pin,...snapshot});
    if (!result?.ok) {const error=new Error(result?.message||'Unable to rotate the queue.');error.code=result?.code;throw error;}
    message('queueStatus',action==='advance'?'Team saved in History. Next team is now first in line.':'Previous team and its original players restored.');
    await load();
    return true;
  } catch(error){reportBlockedAction('queue',error,sortTeams(teams.filter(t=>t.status==='waiting'))[0]?.id);if(error.code==='stale_queue')await load();message('queueStatus',explain(error),true);throw error;}
  finally {publicRotating=false;renderPublic();}
}
$('queuePinForm').addEventListener('submit',async e=>{
  e.preventDefault();
  if(!pendingQueueAction)return;
  const pin=$('queuePinInput').value;
  if(!/^\d{4}$/.test(pin)){message('queuePinStatus','Enter exactly four digits.',true);return;}
  const submit=$('queuePinForm').querySelector('button[type=submit]');
  submit.disabled=true;
  try {await rotateQueue(pendingQueueAction,pin,pendingQueueSnapshot);closeQueuePin();}
  catch(error){if(error.code==='stale_queue'){closeQueuePin();message('queueStatus',explain(error),true);}else{message('queuePinStatus',explain(error),true);$('queuePinInput').select();}}
  finally {submit.disabled=false;}
});
// Next atomically archives the outgoing team and its roster; Previous restores the latest archive and roster.
$('courtGrid').addEventListener('click', async event => {
  const target=event.target.closest('button[data-action]');
  if(!target || !db || publicRotating || maintenancePaused)return;
  const {action}=target.dataset;
  if(action!=='advance' && action!=='undo')return;
  if(!admin){openQueuePin(action,target);return;}
  try {await rotateQueue(action,null);}
  catch(_) { /* rotateQueue displays the error in the public queue status. */ }
});

$('courtGrid').addEventListener('change',event=>{
  const playerSelect=event.target.closest('select[data-live-player-choice]');
  if(playerSelect && admin)pendingLivePlayerDestinations.set(playerSelect.dataset.livePlayerChoice,playerSelect.value);
  const courtSelect=event.target.closest('select[data-live-court-choice]');
  if(courtSelect && admin)pendingLiveTeamCourts.set(courtSelect.dataset.liveCourtChoice,courtSelect.value);
});
$('adminSection').addEventListener('change',event=>{
  const playerSelect=event.target.closest('select[data-live-player-choice]');
  if(playerSelect && admin)pendingLivePlayerDestinations.set(playerSelect.dataset.livePlayerChoice,playerSelect.value);
});
$('courtGrid').addEventListener('click',async event=>{
  const control=event.target.closest('button[data-live-action]');
  if(!control || !admin || saving || !db)return;
  const {liveAction:action,id}=control.dataset;
  const person=players.find(p=>p.id===id);
  const sub=subs.find(p=>p.id===id);
  const team=teamById(id);
  const report=async (operation,success)=>{
    const okay=await runAdmin(operation,success);
    message('queueStatus',okay?success:$('adminStatus').textContent,!okay);
    return okay;
  };
  if(action==='remove-player' && person){
    if(!confirm(`Remove ${person.name} from their team?`))return;
    await report(()=>checkedMutation(db.from('players').delete().eq('id',id)),`${person.name} removed from the lineup.`);
    return;
  }
  if(action==='remove-sub' && sub){
    if(!confirm(`Remove ${sub.name}'s substitute spot?`))return;
    await report(()=>rpc('admin_remove_sub',{target_sub:id}),`${sub.name}'s sub spot removed.`);
    return;
  }
  if(action==='move-player' && person){
    const dest=teams.find(t=>t.id===(pendingLivePlayerDestinations.get(id) ||
      [...$('courtGrid').querySelectorAll('[data-live-player-choice]')].find(el=>el.dataset.livePlayerChoice===id)?.value));
    if(!dest || dest.status!=='waiting'){message('queueStatus','Choose a waiting team.',true);return;}
    if(dest.id===person.team_id){message('queueStatus','Choose a different team.',true);return;}
    if(teamCount(dest)>=maxTeamSize){message('queueStatus','That team is full.',true);return;}
    const okay=await report(()=>rpc('vb_admin_move_player',{p_player:id,p_destination:dest.id}),`${person.name} moved to ${dest.name}.`);
    if(okay)pendingLivePlayerDestinations.delete(id);
    return;
  }
  if(!team)return;
  if(action==='move-team-court'){
    const desired=pendingLiveTeamCourts.has(id)?pendingLiveTeamCourts.get(id):
       [...$('courtGrid').querySelectorAll('[data-live-court-choice]')].find(el=>el.dataset.liveCourtChoice===id)?.value;
    if(desired && !courtById(desired)){message('queueStatus','Select a valid court.',true);return;}
    const okay=await report(()=>checkedMutation(db.from('teams')
      .update({court_id:desired||null,status:'waiting'}).eq('id',id)),`${team.name} court assignment updated.`);
    if(okay)pendingLiveTeamCourts.delete(id);
    return;
  }
  if(action==='move-team-up' || action==='move-team-down'){
    const line=sortTeams(teams.filter(item=>item.status==='waiting'));
    const current=line.findIndex(item=>item.id===id);
    const other=line[current+(action==='move-team-up'?-1:1)];
    if(!other){message('queueStatus','Team is already at the end of the queue in that direction.',true);return;}
    await report(()=>rpc('swap_team_order',{first_id:id,second_id:other.id}),`${team.name} moved in the queue.`);
    return;
  }
});

function showRosterTab(tab) {
  const views = [
    {id:'queue', panel:'activeTeamsPanel',button:'queueTab'},
    {id:'history',panel:'historyPanel',button:'historyTab'},
    {id:'attendance',panel:'attendancePanel',button:'attendanceTab'}
  ];
  for(const view of views) {
    const selected=tab===view.id;
    $(view.panel).classList.toggle('hidden',!selected);
    $(view.button).className=selected?'primary':'secondary';
    $(view.button).setAttribute('aria-selected',String(selected));
  }
  if(tab==='attendance')renderAttendance();
}
$('queueTab').addEventListener('click', () => showRosterTab('queue'));
$('historyTab').addEventListener('click', () => showRosterTab('history'));
$('attendanceTab').addEventListener('click', () => showRosterTab('attendance'));


// Full-screen visitor lock; only Supabase-verified admins may open controls.
$('maintenanceAdminAccess').addEventListener('click',()=>{
  if(admin){
    maintenanceAdminUnlocked=true;
    maintenanceLoginOpen=false;
    syncMaintenanceUI();
    $('adminSection').classList.remove('hidden');
    $('adminSection').scrollIntoView({block:'start'});
  } else {
    maintenanceLoginOpen=!maintenanceLoginOpen;
    syncMaintenanceUI();
    if(maintenanceLoginOpen)$('maintenanceEmail').focus({preventScroll:true});
  }
});
$('maintenanceLoginForm').addEventListener('submit',async event=>{
  event.preventDefault();
  if(!db)return;
  $('maintenanceLoginStatus').textContent='Checking admin access…';
  const result=await db.auth.signInWithPassword({email:$('maintenanceEmail').value.trim(),password:$('maintenancePassword').value});
  if(result.error){$('maintenanceLoginStatus').textContent=result.error.message;return;}
  await checkAdmin();
  if(!admin){$('maintenanceLoginStatus').textContent='This account is not an approved queue admin.';return;}
  $('maintenancePassword').value='';
  maintenanceAdminUnlocked=true;
  maintenanceLoginOpen=false;
  syncMaintenanceUI();
  $('adminSection').classList.remove('hidden');
  $('adminSection').scrollIntoView({block:'start'});
  await load(true);
});
// Keep keyboard navigation inside the maintenance lock screen.
document.addEventListener('keydown',event=>{
  const lock=$('maintenanceOverlay');
  if(lock.classList.contains('hidden') || event.key!=='Tab')return;
  const targets=[...lock.querySelectorAll('button:not([disabled]),input:not([disabled])')].filter(el=>el.getClientRects().length);
  if(!targets.length)return;
  const first=targets[0],last=targets.at(-1);
  if(event.shiftKey && (document.activeElement===first||!lock.contains(document.activeElement))){event.preventDefault();last.focus();}
  else if(!event.shiftKey && (document.activeElement===last||!lock.contains(document.activeElement))){event.preventDefault();first.focus();}
},true);
$('maintenanceBannerReopen').addEventListener('click',()=>{
  maintenanceAdminUnlocked=false;
  syncMaintenanceUI();
});
async function setMaintenancePaused(value){
  if(!admin || saving)return;
  if(value && !confirm('PAUSE ALL VISITOR CHANGES? A full-screen red warning will cover both the homepage and kiosk. Admins may still correct the queue.'))return;
  const done=await runAdmin(()=>rpc('vb_admin_set_maintenance_paused',{p_paused:value}),value?'Queue PAUSED. Full-screen warning is active.':'Queue RESUMED. Visitor changes are available.');
  if(done){
    maintenanceAdminUnlocked=value;
    maintenanceLoginOpen=false;
    syncMaintenanceUI();
  }
}
$('maintenancePauseBtn').addEventListener('click',()=>void setMaintenancePaused(true));
$('maintenanceResumeBtn').addEventListener('click',()=>void setMaintenancePaused(false));
$('maintenanceHeaderToggle').addEventListener('click',()=>void setMaintenancePaused(!maintenancePaused));

$('adminToggle').addEventListener('click',() => {
  $('adminSection').classList.toggle('hidden');
  if (!$('adminSection').classList.contains('hidden')) {
    $('adminSection').scrollIntoView({behavior:'smooth'});
    if(admin) {void loadWifiForAdmin();void refreshWatchSettings();}
  }
});
$('loginForm').addEventListener('submit',async event => {
  event.preventDefault();
  if (!db) return;
  const result = await db.auth.signInWithPassword({
    email:$('adminEmail').value.trim(),password:$('adminPassword').value
  });
  if (result.error) {message('loginStatus',explain(result.error),true);return;}
  await checkAdmin();
  if (!admin) message('loginStatus','Signed in, but this account is not authorized in admin_users.',true);
  else {
    $('adminPassword').value='';
    message('loginStatus','');
    await load(true);
    await loadWifiForAdmin();
  }
});
$('logoutBtn').addEventListener('click',async() => {
  if (!db) return;
  await db.auth.signOut();
  maintenanceAdminUnlocked=false;
  await checkAdmin();
});

$('siteTheme').addEventListener('change', () => {
  if (!admin) return;
  themePreviewPending = true;
  applyTheme($('siteTheme').value);
  $('siteTheme').value = siteTheme;
  message('adminStatus','Previewing '+siteTheme+'. Press Apply theme to save for everyone.');
});

$('saveSiteTheme').addEventListener('click',async() => {
  const selected = $('siteTheme').value;
  if (!THEME_NAMES.includes(selected) || !admin || saving) return;
  // Verify the returned setting rather than assuming an UPDATE matched a row.
  const applied = await runAdmin(async () => {
    const result = await db.from('queue_settings')
      .update({site_theme:selected}).eq('id',true).select('site_theme').maybeSingle();
    if (result.error) throw result.error;
    if (!result.data) throw new Error('Theme was not saved: no settings row was updated. Run fix_theme_permissions.sql in Supabase.');
    if (result.data.site_theme !== selected) throw new Error('Supabase returned a different theme than requested.');
    themePreviewPending = false;
    savedSiteTheme = result.data.site_theme;
    applyTheme(savedSiteTheme);
  }, 'Theme saved for everyone: ' + selected);
  if (!applied) {
    themePreviewPending = false;
    applyTheme(savedSiteTheme);
    $('siteTheme').value = selected;
  }
});
$('showPlayerPositions').addEventListener('change', async (event) => {
  if (!admin || saving) return;
  const requested = event.target.checked;
  const previous = showPlayerPositions;
  // Instantly update current view; revert if the database refuses the change.
  showPlayerPositions = requested;
  renderPublic();
  renderAdmin();
  const saved = await runAdmin(async () => {
    const {data,error} = await db.from('queue_settings')
      .update({show_player_positions:requested}).eq('id',true)
      .select('show_player_positions').maybeSingle();
    if (error) throw error;
    if (!data || data.show_player_positions !== requested)
      throw new Error('Position visibility was not saved. Run V1.08 SQL in Supabase and retry.');
  }, requested ? 'Preferred positions are now shown to everyone.' : 'Preferred positions are hidden from public rosters, History, and Kiosk Mode.');
  if (!saved) {
    showPlayerPositions = previous;
    renderPublic();
    renderAdmin();
  } else if (realtimeChannel && realtimeConnected) {
    // Inform open kiosk screens immediately. The event carries no visibility value:
    // recipients always verify the authoritative setting directly from Supabase.
    void realtimeChannel.send({type:'broadcast',event:'queue_changed',payload:{refresh:true}})
      .catch(() => { /* The server-side trigger and 60-second fallback still apply. */ });
  }
});
const ruleInputs={similar:'relaxSimilar',browser:'relaxBrowser',sub_distance:'relaxSubDistance',sub_registered:'relaxSubRegistered'};
function paintRuleOverrides(){
 for(const [key,id] of Object.entries(ruleInputs)){const input=$(id);input.checked=ruleOverrides[key];input.disabled=!admin||!rulesReady||saving;}
 $('restoreRules').disabled=!admin||!rulesReady||saving||!Object.values(ruleOverrides).some(Boolean);
}
async function saveRuleOverride(key,disabled){
 if(!admin||!rulesReady||saving){paintRuleOverrides();return;}
 if(disabled&&!confirm('Temporarily disable this restriction for everyone?')){paintRuleOverrides();return;}
 if(key==='restore'&&!confirm('Restore the four temporary signup and substitute rules? Saved bans, session status, PIN, capacity and bell settings stay unchanged.')){paintRuleOverrides();return;}
 let result;
 const ok=await runAdmin(async()=>{result=await rpc('vb_admin_set_rules_v142',{p_rule:key,p_disabled:disabled});if(!result||Object.keys(ruleInputs).some(k=>typeof result[k]!=='boolean'))throw Error('Restriction setting was not confirmed.');ruleOverrides=result;},key==='restore'?'Normal signup and substitute rules restored.':'Restriction setting saved for everyone.');
 paintRuleOverrides();
}
for(const [key,id] of Object.entries(ruleInputs))$(id).addEventListener('change',event=>{const value=event.target.checked;event.target.blur();void saveRuleOverride(key,value);});
$('restoreRules').addEventListener('click',()=>void saveRuleOverride('restore',false));
$('saveQueuePin').addEventListener('click',async()=>{
  if(!admin||saving)return;
  const code=$('newQueuePin').value.trim();
  if(!/^\d{4}$/.test(code)){message('adminStatus','Enter exactly four digits for the new court-control PIN.',true);return;}
  const saved=await runAdmin(()=>rpc('set_queue_control_pin',{new_pin:code}),'New four-digit court-control PIN saved. Share it only with people allowed to control the queue.');
  if(saved)$('newQueuePin').value='';
});
$('saveMaxTeamSize').addEventListener('click',async() => {
  const number = Number($('maxTeamSize').value);
  if (!Number.isInteger(number) || number<1 || number>50) {
    message('adminStatus','Choose a team limit from 1 to 50.',true);return;
  }
  await runAdmin(() => checkedMutation(db.from('queue_settings')
    .update({max_team_size:number}).eq('id',true)),'Team limit updated');
});
$('addTeamBtn').addEventListener('click',async() => {
  let name;
  try {name=validName($('newTeamName').value);} catch(e){message('adminStatus',e.message,true);return;}
  if (await runAdmin(() => checkedMutation(db.from('teams').insert({name})),'Team added'))
    $('newTeamName').value='';
});
$('addCourtBtn').addEventListener('click',async() => {
  let name;
  try {name=validName($('newCourtName').value,40);} catch(e){message('adminStatus',e.message,true);return;}
  const nextSort = Math.max(0,...courts.map(court => Number(court.sort_order)||0))+1;
  if (await runAdmin(() => checkedMutation(db.from('courts')
    .insert({name,sort_order:nextSort})),'Court added')) $('newCourtName').value='';
});
$('endDayBtn').addEventListener('click',async()=>{
  if (!admin || registrationClosed || saving) return;
  if (!confirm('Close registrations and substitute signups for this session? Current players, teams and History stay untouched. You can use Resume Day to reopen without resetting.')) return;
  await runAdmin(()=>rpc('vb_end_day',{}),'Day ended. Registration and substitutes are now closed; History was preserved.');
});
$('resumeDayBtn').addEventListener('click',async()=>{
  if(!admin || !registrationClosed || saving) return;
  if(!confirm('Resume this session and reopen player and substitute registration? Current signups, queue order and History will stay exactly as they are.')) return;
  await runAdmin(()=>rpc('vb_resume_day',{}),'Registration reopened for this session. All players, teams, queue positions and History are unchanged.');
});
function setAdminDeviceVisibility(visible) {
  showAdminDeviceCodes=Boolean(admin && visible);
  // renderAdmin keeps focused inputs untouched during live refreshes.
  // Explicitly update both places for a deliberate admin toggle change.
  $('adminShowDeviceCodes').checked=showAdminDeviceCodes;
  $('attendanceShowDeviceCodes').checked=showAdminDeviceCodes;
  renderAdmin();
  renderPublic(); // Also update optional browser codes in Live Team Lineup.
}
$('adminShowDeviceCodes').addEventListener('change',event=>{
  const value=event.target.checked;
  event.target.blur();
  setAdminDeviceVisibility(value);
});
$('attendanceShowDeviceCodes').addEventListener('change',event=>{
  setAdminDeviceVisibility(event.target.checked);
});
$('blockedDeviceList').addEventListener('click',async event=>{
  const button=event.target.closest('button[data-device-unblock]');
  if(!button || !admin)return;
  const code=button.dataset.deviceUnblock;
  if(!confirm(`Unblock browser ${code}? This allows new signups from the same browser again. Existing name bans, if any, remain unchanged.`))return;
  const changed=await runAdmin(()=>rpc('vb_admin_unblock_device',{p_code:code}),'Browser unblocked.');
  if(changed) await loadAdminDeviceData();
});
$('blockNameBtn').addEventListener('click',async()=>{
  if (!admin || saving) return;
  const name=$('blockNameInput').value.trim();
  if (!name) {message('adminStatus','Enter a name to block.',true);return;}
  if (!confirm(`Block the name “${name}” from registering? Already registered players are not automatically removed unless you use Block beside their signup.`)) return;
  const success=await runAdmin(()=>rpc('vb_admin_block_name',{block_name:name}),'Name blocked from registration.');
  if(success){$('blockNameInput').value='';await loadBlockedPeople();renderAdmin();}
});
$('resetDefaultsBtn').addEventListener('click',async() => {
  if (!admin || saving) return;
  const confirmText = prompt(
    'START A NEW DAY? This permanently deletes all CURRENT player signups, courts, teams and current-session Undo.\n' +
    'It then creates one Intermediate court and 12 empty teams (maximum 6 players each).\n' +
    'The last 30 days of History and your admin login are KEPT. Registrations reopen. PIN becomes 1111, and standard sub rules return.\n\nType RESET to continue:'
  );
  if (confirmText !== 'RESET') {
    if (confirmText !== null) message('adminStatus','Reset cancelled. Type RESET in capital letters to confirm.');
    return;
  }
  const success = await runAdmin(() => rpc('reset_to_intermediate',{}),
    'New session started. Active teams cleared, History kept, registration reopened. Court PIN reset to 1111; normal sub restrictions restored.');
  if (success) { pendingDestinations.clear(); setFollow(''); }
});

$('adminSection').addEventListener('change', event => {
  const select = event.target.closest('[data-team-court]');
  if (select) pendingDestinations.set(select.dataset.teamCourt,select.value);
});
document.addEventListener('click',async event => {
  const target = event.target.closest('button[data-action]');
  if (!target || !admin || saving || !target.closest('#adminSection,#approvalQueueBackdrop')) return;
  const {action,id} = target.dataset;
  const team = teamById(id), player = players.find(item => item.id===id), court = courtById(id);

  if(action==='ruleOpenBans'||action==='ruleOpenSafety'){closeQuickDialog();$('adminSection').classList.remove('hidden');const section=$(action==='ruleOpenBans'?'browserRestrictionsPanel':'restrictionsPanel');section.open=true;section.scrollIntoView({block:'start'});return;}
  if(['ruleAllow','ruleDismiss','ruleRevoke'].includes(action)){
    const choice={ruleAllow:'allow',ruleDismiss:'dismiss',ruleRevoke:'revoked'}[action];
    if(choice==='allow'&&!confirm('Allow this exact substitute once? The requesting browser must retry within five minutes. Capacity, duplicate, opt-out and ban protections still apply.'))return;
    target.disabled=true;await runAdmin(()=>rpc('vb_admin_decide_rule_v145',{p_id:id,p_action:choice}),choice==='allow'?'Exception approved. Ask player to retry.':choice==='revoked'?'Exception revoked.':'Alert dismissed.');
    $('approvalQueueStatus').textContent=$('adminStatus').textContent;target.disabled=false;void refreshSignupReviews();return;
  }
  if(action==='nameAlertTrust'||action==='nameTrustRevoke'){
    const remember=action==='nameAlertTrust';
    if(!confirm(remember?'Remember these two names on these recorded browsers? Future similar-name alerts for this exact pair will be suppressed across sessions until revoked. All other signup protections stay on.':'Revoke this trusted match? Future matching signups will generate reviews again.'))return;
    target.disabled=true;
    const ok=await runAdmin(()=>rpc(remember?'vb_admin_trust_name_match_v146':'vb_admin_revoke_name_match_v146',{p_id:id}),remember?'Trusted match saved. Future matching name alerts suppressed.':'Trust revoked. Future matching signups will be reviewed.');
    if(admin){
      if(remember)$('approvalQueueStatus').textContent=$('adminStatus').textContent;
      else if(!ok)$('trustedNameStatus').textContent=$('adminStatus').textContent;
      if(ok){await refreshTrustedNameMatches();void refreshSignupReviews();}
    }
    target.disabled=false;return;
  }
  if(['nameAlertDismiss','nameAlertApproval','nameAlertBan'].includes(action)){
    const choice={nameAlertDismiss:'dismiss',nameAlertApproval:'approval',nameAlertBan:'ban'}[action];
    if(choice!=='dismiss'&&!confirm(choice==='ban'?'Block future signups from the NEW signup browser? Shared phones may be affected. Existing roster spots remain; pending requests from this browser will be declined.':'Require admin approval for future regular signups from the NEW signup browser? Shared phones may be affected. Existing roster spots remain.'))return;
    target.disabled=true;
    await runAdmin(()=>rpc('vb_admin_decide_name_alert_v144',{p_id:id,p_action:choice}),choice==='dismiss'?'Alert dismissed; no restrictions applied.':choice==='ban'?'Browser blocked from future signups.':'Future signups require approval.');
    $('approvalQueueStatus').textContent=$('adminStatus').textContent;target.disabled=false;void refreshSignupReviews();return;
  }
  if(['softBrowser','removeSoftBrowser','softRequest','removeSoftRequest','removeSoftRestriction'].includes(action)){
    const enabled=action==='softBrowser'||action==='softRequest';
    const kind=action==='removeSoftRestriction'?'restriction':action==='softRequest'||action==='removeSoftRequest'?'request':target.dataset.deviceKind;
    if(!confirm(enabled?'Require admin approval for every future team signup from this browser? Substitute signups are exempt. Existing signups remain unchanged. Shared phones are affected.':'Remove the approval-only restriction for this browser? Existing pending requests still need a decision.'))return;
    await runAdmin(()=>rpc('vb_admin_set_browser_approval_v130',{p_kind:kind,p_id:id,p_enabled:enabled}),enabled?'Browser now requires admin approval.':'Browser approval requirement removed.');
    void refreshSignupReviews();return;
  }
  if(['approveSignupReview','rejectSignupReview','banSignupReview','unbanSignupReview'].includes(action)){
    if(action==='banSignupReview'&&!confirm('Reject this group and block new registrations from this browser? Shared phones may be affected. Existing signups will not be removed.'))return;
    const mode=({approveSignupReview:'approve',rejectSignupReview:'reject',banSignupReview:'ban',unbanSignupReview:'unban'})[action];
    const indices=reviewSelection.get(id)||[];const row=approvalRows.find(r=>r.id===id);
    if(mode==='approve'&&row&&indices.length<row.names.length&&!confirm('Approve selected players and decline the unselected players?'))return;
    target.disabled=true;const ok=await runAdmin(()=>mode==='approve'?rpc('vb_admin_approve_selected_v133',{p_id:id,p_indices:indices}):rpc('vb_admin_decide_signup_v128',{p_id:id,p_action:mode}),mode==='approve'?'Selected players approved.':mode==='unban'?'Browser unblocked.':'Request rejected.');
    $('approvalQueueStatus').textContent=$('adminStatus').textContent;target.disabled=false;void refreshSignupReviews();return;
  }
  if (action==='deviceOnlyBan') {
    const kind=target.dataset.deviceKind;
    const known = kind==='sub'?subs.find(item=>item.id===id):player;
    const code=adminDeviceCode(kind,id);
    if(!known || !code) {
      message('adminStatus','No browser code is recorded for this signup. It may predate V1.14.',true);
      return;
    }
    if(!confirm(`Ban browser ${code} only? The name “${known.name}” will NOT be banned. This will remove ALL current team/sub signups made from the same browser, including others registered together. Continue?`))return;
    const values=kind==='sub' ? {p_sub:id,p_player:null,remove_signups:true} : {p_player:id,p_sub:null,remove_signups:true};
    const changed=await runAdmin(()=>rpc('vb_admin_block_device_only',values),`Browser ${code} blocked without banning the name.`);
    if(changed)await loadAdminDeviceData();
    return;
  }
  if (action==='blockPlayer' && player) {
    if (!confirm(`Block ${player.name} from signing up and remove their active registration?`)) return;
    const blockDevice=confirm('Also block the browser used for this signup? This may affect other players who registered using the same shared phone. Cancel = block the name only.');
    const success=await runAdmin(()=>rpc('vb_admin_block_player',{target_player:id,block_device:blockDevice}),'Player removed and blocked.');
    if (success){await loadBlockedPeople();renderAdmin();}
    return;
  }
  if (action==='blockSub') {
    const sub = subs.find(item => item.id === id);
    if (!sub || !confirm(`Block ${sub.name} and remove their active substitute and team signups?`)) return;
    const blockDevice=confirm('Also block the browser used for this substitute signup? Cancel = block the name only.');
    const success=await runAdmin(()=>rpc('vb_admin_block_sub',{target_sub:id,block_device:blockDevice}),'Substitute and matching active signups removed; name blocked.');
    if (success){await loadBlockedPeople();renderAdmin();}
    return;
  }
  if (action==='unblockPerson') {
    if(!confirm(`Unblock “${id}” so this name can register again?`))return;
    const success=await runAdmin(()=>rpc('vb_admin_unblock_name',{target_name:id}),'Name unblocked.');
    if(success){await loadBlockedPeople();renderAdmin();}
    return;
  }
  if (action==='renameCourt' && court) {
    const name = prompt('New court name',court.name);
    if (name===null) return;
    try {await runAdmin(() => checkedMutation(db.from('courts').update({name:validName(name,40)}).eq('id',id)),'Court renamed');}
    catch(e){message('adminStatus',e.message,true);}
    return;
  }
  if (action==='deleteCourt' && court) {
    const affected = teams.filter(team => team.court_id===id).length;
    if (!confirm(`Remove ${court.name}? ${affected} assigned team(s) will become unassigned and return to waiting. No player signups will be deleted.`)) return;
    await runAdmin(() => rpc('remove_court',{target_court:id}),'Court removed; its teams are now unassigned');
    return;
  }
  if (action==='editTeam' && team) {
    const name = prompt('Team name',team.name);
    if (name===null) return;
    try {await runAdmin(() => checkedMutation(db.from('teams').update({name:validName(name)}).eq('id',id)),'Team renamed');}
    catch(e){message('adminStatus',e.message,true);}
    return;
  }
  if (action==='deleteTeam' && team) {
    if (!confirm(`Permanently delete ${team.name} and ALL ${roster(team).length} of its player signups?`)) return;
    await runAdmin(() => checkedMutation(db.from('teams').delete().eq('id',id)),'Team and signups removed');
    return;
  }
  if (action==='moveTeam' && team) {
    const destination = pendingDestinations.has(id) ? pendingDestinations.get(id)
      : document.querySelector(`[data-team-court="${id}"]`)?.value;
    const court_id = destination || null;
    const success = await runAdmin(() => checkedMutation(db.from('teams')
      .update({court_id,status:'waiting'}).eq('id',id)),'Team moved to waiting');
    if (success) pendingDestinations.delete(id);
    return;
  }
  if (action==='wait' && team) {
    await runAdmin(() => checkedMutation(db.from('teams')
      .update({status:'waiting'}).eq('id',id)),'Team returned to waiting');
    return;
  }
  if ((action==='up' || action==='down') && team) {
    const list = sortTeams(teams.filter(item => item.status==='waiting'));
    const index = list.findIndex(item => item.id === id);
    const other = list[index + (action==='up'?-1:1)];
    if (!other) {message('adminStatus','This team cannot move further in the queue.',true);return;}
    await runAdmin(() => rpc('swap_team_order',{first_id:id,second_id:other.id}),'Waiting order changed');
    return;
  }
  if (action==='renamePlayer' && player) {
    const name = prompt('Player name',player.name);
    if (name===null) return;
    try {await runAdmin(() => checkedMutation(db.from('players').update({name:(()=>{const n=validName(name);ensureUniquePlayerName(n,id);return n;})()}).eq('id',id)),'Player renamed');}
    catch(e){message('adminStatus',e.message,true);}
    return;
  }
  if (action==='editPosition' && player) {
    const input = prompt('Select a preferred position:\n'+positions.map((value,index)=>`${index+1}. ${value}`).join('\n'));
    if (input===null) return;
    const position = positions[Number(input)-1];
    if (!position) {message('adminStatus','Select a valid position number.',true);return;}
    await runAdmin(() => checkedMutation(db.from('players')
      .update({preferred_position:position}).eq('id',id)),'Preferred position changed');
    return;
  }
  if (action==='movePlayer' && player) {
    const selector=[...document.querySelectorAll('[data-live-player-choice]')]
      .find(item=>item.dataset.livePlayerChoice===id && $('adminSection').contains(item));
    const destination=teams.find(item=>item.id===(selector?.value||pendingLivePlayerDestinations.get(id)) && item.status==='waiting');
    if(!destination){message('adminStatus','Choose a waiting team in the dropdown.',true);return;}
    if(destination.id===player.team_id){message('adminStatus','Player is already on that team.');return;}
    const result=await runAdmin(()=>rpc('vb_admin_move_player',{p_player:id,p_destination:destination.id}),`Moved ${player.name} to ${destination.name}.`);
    if(result)pendingLivePlayerDestinations.delete(id);
    return;
  }
  if (action==='adminRemoveSub') {
    const item = subs.find(sub=>sub.id===id);
    if (!item || !confirm(`Remove ${item.name} from the substitute list?`)) return;
    await runAdmin(() => rpc('admin_remove_sub',{target_sub:id}),'Substitute removed');
  }
  if (action==='deletePlayer' && player) {
    if (!confirm(`Remove ${player.name} from the signup list?`)) return;
    await runAdmin(() => checkedMutation(db.from('players').delete().eq('id',id)),'Player removed');
  }
});

// V1.35: admin-only Watch preferences and one-time remote credentials.
let watchBusy=false, watchTestTimer=null,watchEpoch=0;
function clearWatchSecret(){watchEpoch++;$('watchSecret').value='';$('watchSecret').type='password';$('watchSecretBox').classList.add('hidden');$('watchShowSecret').textContent='Show key';if(watchTestTimer){clearInterval(watchTestTimer);watchTestTimer=null;}}
$('watchEndpoint').value=SUPABASE_URL.replace(/\/$/,'')+'/functions/v1/vb-watch';
function maybeOpenApprovalLink(){
 if(!admin||!document.documentElement.classList.contains('rules-accepted')||new URL(location.href).searchParams.get('approvals')!=='1')return;
 const url=new URL(location.href);url.searchParams.delete('approvals');history.replaceState(null,'',url);
 openQuickDialog('approvalQueueBackdrop');void refreshSignupReviews();
}
function renderWatchState(state,applySettings=true){
 if(!admin||!state||typeof state.enabled!=='boolean')return;
 if(applySettings){$('watchEnabled').checked=state.enabled;$('watchReminders').checked=state.reminders;$('watchInterval').value=String(state.reminder_minutes);}
 const timestamp=value=>value?new Date(value).toLocaleString():'Not recorded';
 const labels={connected:'Connected (authenticated worker response)',unauthorized:'Unauthorized — compare VB_WATCH_WORKER_KEY in Vault and Edge secrets; check JWT setting',network_error:'Network error or timeout',not_found:'Worker URL not found — check vb-watch deployment',service_error:'Edge Function/database error — check logs',unexpected_response:'Unexpected worker response',vault_missing:'Vault worker setup incomplete',stale:'No recent worker check — verify cron job',unknown:'Not checked yet'};
 const errors={missing_pushover_keys:'Pushover Edge secrets missing',pushover_auth:'Pushover authentication rejected',pushover_rate_limit:'Pushover usage/rate limit',pushover_rejected:'Pushover rejected the message or credentials',pushover_unavailable:'Pushover server unavailable',pushover_timeout:'Pushover network error or timeout',unknown:'Delivery failed — check Edge Function logs'};
 const health=$('watchHealth');health.replaceChildren();
 const add=(label,value)=>{const dt=document.createElement('dt'),dd=document.createElement('dd');dt.textContent=label;dd.textContent=String(value);health.append(dt,dd);};
 add('Worker connection',(labels[state.worker_health]||'Health unavailable — apply V1.35 SQL')+(state.worker_http?' · HTTP '+state.worker_http:'')+(state.worker_in_flight?' · check queued':''));
 add('Last worker check',timestamp(state.worker_checked_at));
 add('Pushover keys',state.pushover_configured===true?'Present (send a test to verify)':state.pushover_configured===false?'Missing — check Edge Function secrets':'Not verified');
 add('Last accepted delivery',timestamp(state.last_success_at));
 add('Failed sends since V1.35',state.failed_deliveries??'Unavailable');
 add('Pending approval groups',state.pending_count??'Unavailable');
 add('Groups not yet notified',state.unsent_count??'Unavailable');
 if(state.retry_after&&new Date(state.retry_after)>new Date())add('Retry eligible after',timestamp(state.retry_after));
 if(state.last_delivery_error)add('Last send error',errors[state.last_delivery_error]||'Unknown delivery error');
 if(state.test_state&&state.test_state!=='none')add('Latest test',({accepted:'Accepted by Pushover',pending:'Queued / retrying',expired:'Expired — fix errors and send another test'})[state.test_state]||state.test_state);
 $('watchDelivery').textContent=(state.last_result||'No delivery attempted.')+(state.last_attempt_at?' Last attempt: '+timestamp(state.last_attempt_at):'');
 const host=$('watchTokenList');host.replaceChildren();
 for(const token of state.tokens||[]){const row=document.createElement('div');row.className='v134-token';const info=document.createElement('div');const name=document.createElement('strong');name.textContent=token.label;const detail=document.createElement('p');detail.className='hint';detail.textContent='Expires '+new Date(token.expires_at).toLocaleDateString()+' · '+(token.last_used_at?'Last used '+new Date(token.last_used_at).toLocaleString():'Not used yet');info.append(name,detail);const b=document.createElement('button');b.type='button';b.className='danger small';b.textContent='Revoke';b.addEventListener('click',()=>{if(confirm('Revoke remote access for this device?'))void watchAction('vb_watch_admin_revoke_v134',{p_id:token.id},'Remote key revoked.');});row.append(info,b);host.append(row);}
 if(!host.children.length)host.textContent='No active remote keys.';
}
async function refreshWatchSettings(applySettings=true){
 if(!admin||watchBusy)return;const epoch=watchEpoch;
 try{const result=await rpc('vb_watch_admin_state_v134',{});if(admin&&epoch===watchEpoch)renderWatchState(result,applySettings);}
 catch(e){if(admin&&epoch===watchEpoch)message('watchStatus','Watch settings unavailable: '+explain(e),true);}
}
async function watchAction(name,args,success){
 if(!admin||watchBusy)return;watchBusy=true;const epoch=watchEpoch;const buttons=['watchSave','watchTest','watchMint','watchRefresh'].map($);buttons.forEach(b=>b.disabled=true);
 try{const data=await rpc(name,args);if(!admin||epoch!==watchEpoch)return;
 if(name==='vb_watch_admin_mint_v134'){$('watchSecret').value=data.key;$('watchSecret').type='password';$('watchSecretBox').classList.remove('hidden');$('watchShowSecret').textContent='Show key';$('watchLabel').value='';const latest=await rpc('vb_watch_admin_state_v134',{});if(admin&&epoch===watchEpoch)renderWatchState(latest);}
 else renderWatchState(data);
 if(admin&&epoch===watchEpoch)message('watchStatus',success);
 if(name==='vb_watch_admin_test_v134'){if(watchTestTimer)clearInterval(watchTestTimer);let tries=0;watchTestTimer=setInterval(()=>{if(!admin||++tries>36){clearInterval(watchTestTimer);watchTestTimer=null;return;}void refreshWatchSettings(false);},5000);}
 }catch(e){if(admin&&epoch===watchEpoch)message('watchStatus',explain(e),true);}
 finally{watchBusy=false;buttons.forEach(b=>b.disabled=false);}
}
$('watchSave').addEventListener('click',()=>void watchAction('vb_watch_admin_settings_v134',{p_enabled:$('watchEnabled').checked,p_reminders:$('watchReminders').checked,p_minutes:Number($('watchInterval').value)},'Settings saved.'));
$('watchTest').addEventListener('click',()=>void watchAction('vb_watch_admin_test_v134',{},'Test queued. Check your Watch and delivery status.'));
$('watchRefresh').addEventListener('click',()=>void refreshWatchSettings());
$('watchMint').addEventListener('click',()=>{if(!admin)return;if($('watchSecret').value&&!confirm('Discard the displayed key and create another?'))return;const label=$('watchLabel').value.trim();if(!label){message('watchStatus','Enter a device label first.',true);return;}clearWatchSecret();void watchAction('vb_watch_admin_mint_v134',{p_label:label},'Remote key created. Copy it into Shortcuts now.');});
$('watchDismissKey').addEventListener('click',clearWatchSecret);
$('watchShowSecret').addEventListener('click',()=>{if(!admin)return;const f=$('watchSecret');f.type=f.type==='password'?'text':'password';$('watchShowSecret').textContent=f.type==='password'?'Show key':'Hide key';});
async function copyWatchField(id){if(!admin)return;try{await navigator.clipboard.writeText($(id).value);message('watchStatus','Copied.');}catch{const f=$(id);f.type='text';f.focus();f.select();message('watchStatus','Select Copy from the highlighted text.');}}
$('watchCopy').addEventListener('click',()=>void copyWatchField('watchSecret'));
$('watchCopyEndpoint').addEventListener('click',()=>void copyWatchField('watchEndpoint'));
// Opening a notification URL after the rules gate closes should open the review popup.
new MutationObserver(()=>{if(typeof admin!=='undefined')maybeOpenApprovalLink();}).observe(document.documentElement,{attributes:true,attributeFilter:['class']});
const nextBell=createNextBell(db,{snapshot:()=>{const {p_last,...expected}=queueRotationSnapshot();return expected;},blocked:()=>publicRotating||maintenancePaused||!courts.length||!timingReadAt||Date.now()-timingReadAt>120000,isAdmin:()=>admin,refresh:()=>scheduleRefresh(0),notify:(text,error)=>{if(error)reportBlockedAction('bell',text,sortTeams(teams.filter(t=>t.status==='waiting'))[0]?.id);message('nextBellStatus',text,error);}});
if (!configured) {
  $('setupAlert').classList.remove('hidden');
  $('setupAlert').textContent = 'Database not connected. Check config.js (use the base https://project.supabase.co URL and publishable key).';
  $('signupForm').querySelector('button[type="submit"]').disabled = true;
} else {
  await checkAdmin();
  await load();
  startRealtime();
  setInterval(()=>{if(!document.hidden)refreshPublicTiming();},15000);
  // Only review work needs this short refresh; no roster polling change.
  setInterval(()=>{if(!document.hidden&&(admin||Object.values(signupReviewReceipts).some(r=>r.secret)))void refreshSignupReviews();},15000);
  // Reliable backup if a socket cannot connect, a message is missed or Realtime is disabled.
  setInterval(() => {
    if (document.hidden) return;
    scheduleRefresh(0);
    if (!realtimeConnected && navigator.onLine && !realtimeRetryTimer) {
      void reconnectRealtime();
    }
  }, BACKUP_REFRESH_MS);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      clearTimeout(realtimeRefreshTimer);
      realtimeRefreshTimer = null;
      connectionStatus('paused');
      void stopRealtime();
    } else {
      startRealtime();
      scheduleRefresh(0);
    }
  });
  window.addEventListener('online', () => {
    void reconnectRealtime();
    scheduleRefresh(0);
  });
  window.addEventListener('offline', () => connectionStatus('offline'));
  // iOS Safari can restore a page from its back-forward cache without reloading it.
  window.addEventListener('pageshow', event => {
    if (event.persisted && !document.hidden) {
      startRealtime();
      scheduleRefresh(0);
    }
  });
}
