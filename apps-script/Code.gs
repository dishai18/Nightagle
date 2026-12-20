/**
 * Nightangle Background Automation (Google Apps Script)
 * Zero-billing background runner — executes every ~15 minutes inside your own Google account.
 * Single source of truth: "Nightangle Private Vault" Google Sheet.
 */

var DEFAULT_OWNER_PLACEHOLDER = 'REPLACE_WITH_YOUR_AUTHORIZED_GMAIL';
var OWNER_EMAIL_PROP = 'NIGHTANGLE_OWNER_EMAIL';
var SHEET_ID_PROP = 'NIGHTANGLE_VAULT_SHEET_ID';
var LAST_SCAN_PROP = 'NIGHTANGLE_LAST_SCAN_ISO';
var OPTED_IN_PROP = 'NIGHTANGLE_OPTED_IN';
var SENT_DEDUP_PROP = 'NIGHTANGLE_SENT_KEYS_JSON';

function getConfiguredOwnerEmail() {
  var props = PropertiesService.getScriptProperties();
  var stored = props.getProperty(OWNER_EMAIL_PROP);
  if (stored) return stored;
  if (DEFAULT_OWNER_PLACEHOLDER.indexOf('REPLACE_WITH_') !== 0) {
    return DEFAULT_OWNER_PLACEHOLDER;
  }
  return Session.getEffectiveUser().getEmail();
}

function setup(vaultSheetId, optionalOwnerEmail) {
  var activeEmail = Session.getEffectiveUser().getEmail().toLowerCase();
  var props = PropertiesService.getScriptProperties();
  var targetOwner = (optionalOwnerEmail || props.getProperty(OWNER_EMAIL_PROP) || activeEmail).toLowerCase();
  if (activeEmail !== targetOwner) {
    throw new Error('Owner verification failed: run setup() from your authorized Google account.');
  }
  var targetId = vaultSheetId || props.getProperty(SHEET_ID_PROP);
  if (!targetId) {
    throw new Error('Pass your Nightangle Private Vault Google Sheet ID to setup(sheetId).');
  }
  props.setProperty(OWNER_EMAIL_PROP, targetOwner);
  props.setProperty(SHEET_ID_PROP, targetId);
  props.setProperty(OPTED_IN_PROP, 'true');

  var triggers = ScriptApp.getProjectTriggers();
  for (var i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === 'scheduledTick') {
      ScriptApp.deleteTrigger(triggers[i]);
    }
  }

  ScriptApp.newTrigger('scheduledTick')
    .timeBased()
    .everyMinutes(15)
    .create();

  return { ok: true, message: 'Nightangle 15-minute background trigger installed for ' + targetOwner };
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
    ownerEmail: getConfiguredOwnerEmail(),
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
    return;
  }
  try {
    runNightangleScan(false);
  } finally {
    lock.releaseLock();
  }
}

function runNightangleScan(isDryTest) {
  var props = PropertiesService.getScriptProperties();
  var ownerEmail = getConfiguredOwnerEmail();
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
  var lookbackMs = lastScanISO
    ? Math.max(new Date(lastScanISO).getTime() - 5 * 60000, now.getTime() - 24 * 3600000)
    : now.getTime() - 6 * 3600000;
  var lookbackEpochSec = Math.floor(lookbackMs / 1000);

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
          to: ownerEmail,
          subject: '[Nightangle-Alert] ' + title,
          body: msg + '\n\nX-Nightangle-Generated: true\nOpen Nightangle to view your linked study PDF and mark done.'
        });
        remSheet.getRange(r + 1, idxStatus + 1).setValue('delivered');
      }
      sentMap[dedupKey] = now.toISOString();
      deliveredCount++;
    }
  }

  var keys = Object.keys(sentMap);
  if (keys.length > 250) {
    var trimmed = {};
    for (var k = keys.length - 150; k < keys.length; k++) trimmed[keys[k]] = sentMap[keys[k]];
    sentMap = trimmed;
  }
  props.setProperty(SENT_DEDUP_PROP, JSON.stringify(sentMap));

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

function doGet() {
  var email = Session.getActiveUser().getEmail();
  var ownerEmail = getConfiguredOwnerEmail();
  if (!ownerEmail || email.toLowerCase() !== ownerEmail.toLowerCase()) {
    return HtmlService.createHtmlOutput('<p>Access denied.</p>');
  }
  var st = status();
  var html = '<div style="font-family:sans-serif;max-width:520px;margin:24px auto;padding:16px">' +
    '<h2>Nightangle Private Fallback</h2>' +
    '<p>Last Scan: ' + st.lastSuccessfulScanISO + '</p>' +
    '<p>Active Triggers: ' + st.activeTriggerCount + '</p>' +
    '</div>';
  return HtmlService.createHtmlOutput(html).setTitle('Nightangle Fallback');
}
