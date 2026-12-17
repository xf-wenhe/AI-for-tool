const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
let mainWindow, arena, hosting = false;
function trusted(event) { return mainWindow && event.sender === mainWindow.webContents && event.senderFrame === event.sender.mainFrame; }
ipcMain.handle('arena:host', async (event, config) => {
  if (!trusted(event)) throw new Error('Unauthorized');
  if (arena || hosting) throw new Error('房间已开启');
  hosting = true;
  try {
    const { createArena } = await import(pathToFileURL(path.join(__dirname, '..', 'network', 'server.js')).href);
    arena = await createArena({ config: { court: config?.court, venue: config?.venue, duration: config?.duration, difficulty:config?.difficulty, teamSize: config?.teamSize, humans: config?.humans } });
    return { key: arena.key, port: arena.port, addresses: arena.addresses };
  } finally { hosting = false; }
});
ipcMain.handle('arena:stop', async event => {
  if (!trusted(event)) throw new Error('Unauthorized');
  if (arena) { const current = arena; arena = null; await current.close(); }
});

function createWindow() {
  const window = new BrowserWindow({
    width: 1360, height: 820, minWidth: 960, minHeight: 600,
    icon: path.join(__dirname, 'icon.png'),
    backgroundColor: '#141b20', title: 'RIM//RUN · 街头篮球联赛', show: false,
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), nodeIntegration: false, contextIsolation: true, sandbox: true }
  });
  mainWindow = window;
  window.setMenuBarVisibility(false);
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', event => event.preventDefault());
  window.once('ready-to-show', () => window.show());
  if (!app.isPackaged && process.env.RIMRUN_DEV_URL === 'http://127.0.0.1:5173') {
    window.loadURL(process.env.RIMRUN_DEV_URL);
  } else {
    window.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }
}
app.setAppUserModelId('com.rimrun.streetleague');
app.whenReady().then(createWindow);
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('before-quit', () => { if (arena) { arena.close(); arena = null; } });
app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
