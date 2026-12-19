import JSZip from 'jszip';

export const APPS_SCRIPT_MANIFEST_JSON = `{
  "timeZone": "Asia/Kolkata",
  "dependencies": {
    "enabledAdvancedServices": [
      {
        "userSymbol": "Calendar",
        "version": "v3",
        "serviceId": "calendar"
      },
      {
        "userSymbol": "Gmail",
        "version": "v1",
        "serviceId": "gmail"
      }
    ]
  },
  "exceptionLogging": "STACKDRIVER",
  "runtimeVersion": "V8",
  "oauthScopes": [
    "https://www.googleapis.com/auth/spreadsheets",
    "https://www.googleapis.com/auth/gmail.readonly",
    "https://www.googleapis.com/auth/calendar.events",
    "https://www.googleapis.com/auth/script.send_mail",
    "https://www.googleapis.com/auth/script.scriptapp"
  ],
  "webapp": {
    "executeAs": "USER_DEPLOYING",
    "access": "MYSELF"
  }
}`;

export function generateAppsScriptCodeGs(ownerEmail: string, sheetIdPlaceholder = 'PASTE_YOUR_NIGHTANGLE_VAULT_SHEET_ID'): string {
  return `/**
 * Nightangle Background Automation (Google Apps Script)
 * Zero-billing background runner — executes every ~15 minutes inside your own Google account.
 * Owner lock: ${ownerEmail}
 * Single source of truth: "Nightangle Private Vault" Google Sheet.
 */

var OWNER_EMAIL = '${ownerEmail}';
var SHEET_ID_PROP = 'NIGHTANGLE_VAULT_SHEET_ID';
var LAST_SCAN_PROP = 'NIGHTANGLE_LAST_SCAN_ISO';
var OPTED_IN_PROP = 'NIGHTANGLE_OPTED_IN';
var SENT_DEDUP_PROP = 'NIGHTANGLE_SENT_KEYS_JSON';

function setup(vaultSheetId) {
  var activeEmail = Session.getEffectiveUser().getEmail().toLowerCase();
  if (activeEmail !== OWNER_EMAIL.toLowerCase()) {
    throw new Error('Owner verification failed: expected ' + OWNER_EMAIL + ', got ' + activeEmail);
  }
  var props = PropertiesService.getScriptProperties();
  var targetId = vaultSheetId || props.getProperty(SHEET_ID_PROP) || '${sheetIdPlaceholder}';
  if (!targetId || targetId === 'PASTE_YOUR_NIGHTANGLE_VAULT_SHEET_ID') {
    throw new Error('Pass your Nightangle Private Vault Google Sheet ID to setup(sheetId).');
  }
  props.setProperty(SHEET_ID_PROP, targetId);
  props.setProperty(OPTED_IN_PROP, 'true');

  // Remove any existing triggers to prevent duplicates
  var triggers = ScriptApp.getProjectTriggers();
  for (var i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === 'scheduledTick') {
      ScriptApp.deleteTrigger(triggers[i]);
    }
  }

  // Installable 15-minute trigger (within Google Apps Script free daily quotas)
  ScriptApp.newTrigger('scheduledTick')
    .timeBased()
    .everyMinutes(15)
    .create();

  return { ok: true, message: 'Nightangle 15-minute background trigger installed for ' + OWNER_EMAIL };
}

function uninstall() {
  var triggers = ScriptApp.getProjectTriggers();
  var removed = 0;
  for (var i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === 'scheduledTick') {
      ScriptApp.deleteTrigger(triggers[i]);
      removed++;
    }
  }
  PropertiesService.getScriptProperties().setProperty(OPTED_IN_PROP, 'false');
  return { ok: true, triggersRemoved: removed };
}

function status() {
  var props = PropertiesService.getScriptProperties();
  var triggers = ScriptApp.getProjectTriggers();
  return {
    ownerEmail: OWNER_EMAIL,
    optedIn: props.getProperty(OPTED_IN_PROP) === 'true',
    sheetIdConfigured: Boolean(props.getProperty(SHEET_ID_PROP)),
    lastSuccessfulScanISO: props.getProperty(LAST_SCAN_PROP) || 'Never',
    activeTriggerCount: triggers.length
  };
}

function testRun() {
  return runNightangleScan(true);
}

function scheduledTick() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) {
    return; // Prevent overlapping runs
  }
  try {
    runNightangleScan(false);
  } finally {
    lock.releaseLock();
  }
}

function runNightangleScan(isDryTest) {
  var props = PropertiesService.getScriptProperties();
  if (!isDryTest && props.getProperty(OPTED_IN_PROP) !== 'true') {
    return { skipped: true, reason: 'Background trigger not opted in.' };
  }
  var sheetId = props.getProperty(SHEET_ID_PROP);
  if (!sheetId) {
    throw new Error('Missing NIGHTANGLE_VAULT_SHEET_ID in Script Properties.');
  }

  var ss = SpreadsheetApp.openById(sheetId);
  var now = new Date();
  var lastScanISO = props.getProperty(LAST_SCAN_PROP);
  // Overlap 5 minutes to recover missed checks without missing mail
  var lookbackMs = lastScanISO ? Math.max(new Date(lastScanISO).getTime() - 5 * 60000, now.getTime() - 24 * 3600000) : now.getTime() - 6 * 3600000;
  var lookbackEpochSec = Math.floor(lookbackMs / 1000);

  // 1. Incremental Gmail check (includes already-read new messages, ignores Nightangle self-loops)
  var query = 'after:' + lookbackEpochSec + ' -in:spam -in:trash -subject:"[Nightangle-Alert]"';
  var threads = GmailApp.search(query, 0, 15);
  var urgentNotices = [];

  for (var i = 0; i < threads.length; i++) {
    var msgs = threads[i].getMessages();
    var lastMsg = msgs[msgs.length - 1];
    var subj = lastMsg.getSubject() || '';
    var body = (lastMsg.getPlainBody() || '').slice(0, 600);
    if (subj.indexOf('[Nightangle-Alert]') === 0) continue;
    if (/exam|admit card|timetable|interview|shortlisted|assessment|scholarship|security alert/i.test(subj + ' ' + body)) {
      urgentNotices.push({
        id: lastMsg.getId(),
        from: lastMsg.getFrom(),
        subject: subj,
        date: Utilities.formatDate(lastMsg.getDate(), 'Asia/Kolkata', 'dd MMM yyyy, hh:mm a') + ' IST'
      });
    }
  }

  // 2. Check Reminders tab for due items & deduplicate
  var remSheet = ss.getSheetByName('Reminders');
  var sentMap = JSON.parse(props.getProperty(SENT_DEDUP_PROP) || '{}');
  var deliveredCount = 0;

  if (remSheet && remSheet.getLastRow() >= 2) {
    var data = remSheet.getDataRange().getValues();
    var headers = data[0];
    var idxSched = headers.indexOf('scheduledAtISO');
    var idxStatus = headers.indexOf('status');
    var idxDedup = headers.indexOf('dedupKey');
    var idxTitle = headers.indexOf('title');
    var idxMsg = headers.indexOf('message');

    for (var r = 1; r < data.length; r++) {
      var statusVal = String(data[r][idxStatus] || '');
      if (statusVal !== 'pending') continue;
      var schedTime = new Date(String(data[r][idxSched]));
      if (isNaN(schedTime.getTime()) || schedTime.getTime() > now.getTime()) continue;

      var dedupKey = String(data[r][idxDedup] || ('row_' + r));
      if (sentMap[dedupKey]) continue;

      var title = String(data[r][idxTitle] || 'Nightangle Reminder');
      var msg = String(data[r][idxMsg] || '');

      if (!isDryTest) {
        MailApp.sendEmail({
          to: OWNER_EMAIL,
          subject: '[Nightangle-Alert] ' + title,
          body: msg + '\\n\\nX-Nightangle-Generated: true\\nOpen Nightangle to view your linked study PDF and mark done.'
        });
        remSheet.getRange(r + 1, idxStatus + 1).setValue('delivered');
      }
      sentMap[dedupKey] = now.toISOString();
      deliveredCount++;
    }
  }

  // Prune old dedup cache keys if large
  var keys = Object.keys(sentMap);
  if (keys.length > 250) {
    var trimmed = {};
    for (var k = keys.length - 150; k < keys.length; k++) trimmed[keys[k]] = sentMap[keys[k]];
    sentMap = trimmed;
  }
  props.setProperty(SENT_DEDUP_PROP, JSON.stringify(sentMap));

  // 3. Write status back to WorkerStatus tab (formula-injection safe)
  var wsSheet = ss.getSheetByName('WorkerStatus') || ss.insertSheet('WorkerStatus');
  if (wsSheet.getLastRow() === 0) {
    wsSheet.appendRow(['lastSuccessfulScanISO', 'status', 'urgentMailMatches', 'remindersDelivered']);
  }
  wsSheet.appendRow([now.toISOString(), 'ok', urgentNotices.length, deliveredCount]);
  props.setProperty(LAST_SCAN_PROP, now.toISOString());

  return {
    ok: true,
    isDryTest: Boolean(isDryTest),
    scannedAtIST: Utilities.formatDate(now, 'Asia/Kolkata', 'dd MMM yyyy, hh:mm a') + ' IST',
    urgentMailMatches: urgentNotices.length,
    remindersDelivered: deliveredCount
  };
}

/**
 * Private Fallback Web App (Deploy -> Execute as Me -> Who has access: Only myself)
 */
function doGet() {
  var email = Session.getActiveUser().getEmail();
  if (email.toLowerCase() !== OWNER_EMAIL.toLowerCase()) {
    return HtmlService.createHtmlOutput('<p>Access denied.</p>');
  }
  var st = status();
  var html = '<div style="font-family:sans-serif;max-width:520px;margin:24px auto;padding:16px">' +
    '<h2>Nightangle Private Fallback</h2>' +
    '<p>Owner: ' + st.ownerEmail + '</p>' +
    '<p>Last Scan: ' + st.lastSuccessfulScanISO + '</p>' +
    '<p>Active Triggers: ' + st.activeTriggerCount + '</p>' +
    '</div>';
  return HtmlService.createHtmlOutput(html).setTitle('Nightangle Fallback');
}
`;
}

export const FIRESTORE_BLUEPRINT_TEMPLATE = {
  entities: {
    OwnerProfile: {
      title: 'OwnerProfile',
      description: 'Single-owner preferences and study profile',
      type: 'object',
      properties: {
        ownerEmail: { type: 'string', maxLength: 160 },
        preferredName: { type: 'string', maxLength: 80 },
        timezone: { type: 'string', maxLength: 40 },
      },
      required: ['ownerEmail'],
    },
    ExamRecord: {
      title: 'ExamRecord',
      description: 'Confirmed or contested exam entry linked to notes and source',
      type: 'object',
      properties: {
        id: { type: 'string', maxLength: 128 },
        subject: { type: 'string', maxLength: 160 },
        dateISO: { type: 'string', maxLength: 20 },
        confirmationState: { type: 'string', maxLength: 32 },
      },
      required: ['id', 'subject', 'dateISO'],
    },
  },
  firestore: {
    '/owners/{ownerUid}/profile/{docId}': {
      schema: 'OwnerProfile',
      description: 'Owner-only profile document',
    },
    '/owners/{ownerUid}/exams/{examId}': {
      schema: 'ExamRecord',
      description: 'Owner-only exam schedule records',
    },
  },
};

export const FIRESTORE_RULES_TEMPLATE = `rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /{document=**} {
      allow read, write: if false;
    }

    function isVerifiedOwner() {
      return request.auth != null
        && request.auth.token.email_verified == true
        && request.auth.token.email == 'dishasharma6391@gmail.com';
    }

    match /owners/{ownerUid}/{subcollection}/{docId} {
      allow read, write: if isVerifiedOwner() && request.auth.uid == ownerUid;
    }
  }
}
`;

export async function downloadProjectBackupZip(params: {
  ownerEmail: string;
  sheetId?: string;
  exportSnapshotJson: string;
}): Promise<void> {
  const zip = new JSZip();
  zip.file('apps-script/Code.gs', generateAppsScriptCodeGs(params.ownerEmail, params.sheetId));
  zip.file('apps-script/appsscript.json', APPS_SCRIPT_MANIFEST_JSON);
  zip.file('firebase/firebase-blueprint.json', JSON.stringify(FIRESTORE_BLUEPRINT_TEMPLATE, null, 2));
  zip.file('firebase/firestore.rules', FIRESTORE_RULES_TEMPLATE);
  zip.file(
    '.env.example',
    [
      'GEMINI_API_KEY="MY_GEMINI_API_KEY"',
      'APP_URL="MY_APP_URL"',
      `OWNER_EMAIL="${params.ownerEmail}"`,
      'CLOUDFLARE_ACCOUNT_ID=""',
      'CLOUDFLARE_API_TOKEN=""',
    ].join('\n')
  );
  zip.file('nightangle-backup.json', params.exportSnapshotJson);
  zip.file(
    'DEPLOYMENT_GUIDE.md',
    [
      '# Nightangle Backup & Deployment Guide',
      '',
      '1. Web App: Deploy via Google AI Studio Build or Cloud Run / Node 22 with `npm run build && npm start`.',
      '2. Set `OWNER_EMAIL`, `GEMINI_API_KEY` (and optional `CLOUDFLARE_*` secrets) in server environment secrets.',
      '3. Background Trigger: Open https://script.google.com -> New Project -> paste `apps-script/Code.gs` and `apps-script/appsscript.json` -> Run `setup("YOUR_VAULT_SHEET_ID")` once.',
      '4. Restore Data: Open Nightangle -> Memory & Data -> Import Backup JSON and select `nightangle-backup.json`.',
    ].join('\n')
  );

  const blob = await zip.generateAsync({ type: 'blob' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `nightangle-bundle-${new Date().toISOString().slice(0, 10)}.zip`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
