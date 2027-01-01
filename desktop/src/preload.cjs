// Only the home screen gets this. Every request is checked again in the app (main.ts).
const { contextBridge, ipcRenderer } = require('electron');
const call = name => arg => ipcRenderer.invoke(`home:${name}`, arg);
contextBridge.exposeInMainWorld('home', Object.fromEntries(['state', 'games', 'host', 'solo', 'join', 'joinFound', 'update', 'apply'].map(n => [n, call(n)])));
