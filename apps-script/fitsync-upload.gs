/**
 * FitSync 免登入上傳
 *
 * 貼在試算表的「擴充功能 → Apps Script」，再部署成「網頁應用程式」。
 * 拿到網址的人都能讀寫這份試算表的紀錄，請把網址當成密碼保管。
 * 想停用時，到「部署 → 管理部署作業」封存就可以了。
 */

const VERSION = 1;

// 只碰這幾個分頁。數字是欄位數。
const TABS = { Sheet1: 19, Cardio_Log: 14, Strength_Log: 18, Diet_Log: 16, Water_Log: 7 };

function doGet() {
  return ContentService.createTextOutput(
    'FitSync 可以用了。請回到「部署」畫面複製網址，貼到 FitSync 的設定。',
  );
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  let answer;
  try {
    const request = JSON.parse(e.postData.contents);
    lock.waitLock(20000); // 一次只處理一個，才不會同時改到同一列
    answer = Object.assign({ ok: true }, handle(request));
    SpreadsheetApp.flush();
  } catch (err) {
    answer = { ok: false, error: String((err && err.message) || err) };
  } finally {
    if (lock.hasLock()) lock.releaseLock();
  }
  return ContentService.createTextOutput(JSON.stringify(answer)).setMimeType(
    ContentService.MimeType.JSON,
  );
}

function handle(request) {
  const book = SpreadsheetApp.getActiveSpreadsheet();
  if (request.action === 'hello') {
    return { version: VERSION, spreadsheetId: book.getId(), name: book.getName() };
  }
  if (request.action === 'read') return { tabs: readTabs(book, request.tabs) };
  if (request.action === 'write') return writeTab(book, request);
  throw new Error('不認得的動作');
}

function checkName(name) {
  if (!Object.prototype.hasOwnProperty.call(TABS, name)) throw new Error('不能使用這個分頁：' + name);
}

/** tabs: [{ name, headers }]。沒有的紀錄分頁會建立起來。 */
function readTabs(book, tabs) {
  const result = {};
  tabs.forEach(function (tab) {
    checkName(tab.name);
    let sheet = book.getSheetByName(tab.name);
    if (!sheet) {
      if (!tab.headers) throw new Error('試算表裡找不到「' + tab.name + '」分頁');
      sheet = book.insertSheet(tab.name, book.getNumSheets());
      sheet.getRange(1, 1, 1, tab.headers.length).setValues([tab.headers]);
    }
    const rows = sheet.getLastRow();
    const cols = Math.min(TABS[tab.name], sheet.getLastColumn());
    result[tab.name] = rows && cols ? sheet.getRange(1, 1, rows, cols).getDisplayValues() : [];
  });
  return result;
}

/**
 * update: [{ row, was, cells }]、remove: [{ row, was }]、add: [cells]、headers: 標題列。
 * was 是 app 剛才看到的那一列。如果已經不一樣，就整批都不寫，請 app 重新讀取。
 */
function writeTab(book, request) {
  checkName(request.tab);
  const sheet = book.getSheetByName(request.tab);
  if (!sheet) throw new Error('試算表裡找不到「' + request.tab + '」分頁');
  const update = request.update || [];
  const remove = request.remove || [];
  const add = request.add || [];

  const moved = update.concat(remove).some(function (change) {
    if (change.row < 1 || change.row > sheet.getLastRow()) return true;
    const now = sheet.getRange(change.row, 1, 1, change.was.length).getDisplayValues()[0];
    return now.join('\n') !== change.was.join('\n');
  });
  if (moved) return { moved: true };

  if (request.headers) {
    makeRoom(sheet, 1, request.headers.length);
    sheet.getRange(1, 1, 1, request.headers.length).setValues([request.headers]);
  }
  update.forEach(function (change) {
    change.cells.forEach(function (cell, i) {
      if (cell !== null) sheet.getRange(change.row, i + 1).setValue(plain(cell)); // null = 不改
    });
  });
  if (add.length > 0) {
    const first = lastFilledRow(sheet, add[0].length) + 1;
    makeRoom(sheet, first + add.length - 1, add[0].length);
    sheet.getRange(first, 1, add.length, add[0].length).setValues(
      add.map(function (cells) {
        return cells.map(plain);
      }),
    );
  }
  // 從下面往上刪，上面的列號才不會跑掉
  remove
    .map(function (change) {
      return change.row;
    })
    .sort(function (a, b) {
      return b - a;
    })
    .forEach(function (row) {
      sheet.deleteRow(row);
    });
  return {};
}

/** 只看紀錄用到的欄位，右邊自己加的欄位不影響新紀錄放在哪一列。 */
function lastFilledRow(sheet, cols) {
  const rows = sheet.getLastRow();
  if (rows === 0) return 0;
  const cells = sheet.getRange(1, 1, rows, Math.min(cols, sheet.getMaxColumns())).getDisplayValues();
  let last = rows;
  while (last > 0 && cells[last - 1].join('') === '') last--;
  return last;
}

function makeRoom(sheet, rows, cols) {
  const moreRows = rows - sheet.getMaxRows();
  if (moreRows > 0) sheet.insertRowsAfter(sheet.getMaxRows(), moreRows);
  const moreCols = cols - sheet.getMaxColumns();
  if (moreCols > 0) sheet.insertColumnsAfter(sheet.getMaxColumns(), moreCols);
}

/** 紀錄裡不會有公式，等號開頭的當成一般文字。 */
function plain(cell) {
  return typeof cell === 'string' && cell.charAt(0) === '=' ? "'" + cell : cell;
}
