// vdmd register / unregister with a mocked registry (nothing touches the real registry).
import { describe, it, expect, beforeEach } from 'vitest';
import { mkdtempSync, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { registerWindows, unregisterWindows, shimScript, registerLinux, unregisterLinux, registerCommand } from '../src/register-node.js';

function mockRegistry(initial = {}) {
  const store = new Map(Object.entries(initial));
  const k = (key, name) => key.toLowerCase() + '|' + name.toLowerCase();
  return {
    store,
    calls: [],
    get(key, name) { return store.has(k(key, name)) ? { type: 'REG_SZ', value: store.get(k(key, name)) } : null; },
    set(key, name, value) { this.calls.push(['set', key, name, value]); store.set(k(key, name), value); },
    deleteValue(key, name) { this.calls.push(['deleteValue', key, name]); store.delete(k(key, name)); },
    deleteKey(key) {
      this.calls.push(['deleteKey', key]);
      for (const kk of [...store.keys()]) if (kk.startsWith(key.toLowerCase() + '|') || kk.startsWith(key.toLowerCase() + '\\')) store.delete(kk);
    },
    keyExists(key) { return [...store.keys()].some((kk) => kk.startsWith(key.toLowerCase())); },
  };
}

let env;
beforeEach(() => { env = { LOCALAPPDATA: mkdtempSync(join(tmpdir(), 'vdmd-reg-')) }; });
const noop = () => {};

describe('vdmd register on Windows', () => {
  it('associates .vdmd under HKCU Classes through a no-console wscript shim', () => {
    const reg = mockRegistry();
    const { shim } = registerWindows({ registry: reg, env, nodePath: 'C:\\Program Files\\nodejs\\node.exe', refresh: noop, log: noop });
    expect(reg.get('HKCU\\Software\\Classes\\.vdmd', '').value).toBe('vdmd.Document');
    const cmd = reg.get('HKCU\\Software\\Classes\\vdmd.Document\\shell\\open\\command', '').value;
    expect(cmd).toBe('wscript.exe //B //Nologo "' + shim + '" "%1"');
    expect(reg.get('HKCU\\Software\\Classes\\vdmd.Document\\DefaultIcon', '').value).toMatch(/vdmd\.ico,0$/);
    expect(reg.calls.every((c) => c[1].startsWith('HKCU\\Software\\Classes'))).toBe(true);
    const text = readFileSync(shim, 'utf16le');
    expect(text).toContain('"C:\\Program Files\\nodejs\\node.exe"');
    expect(text).toContain('vdmd.js');
    expect(text).toMatch(/, 0, False/);
  });

  it('unregister removes everything register added', () => {
    const reg = mockRegistry();
    const { shim } = registerWindows({ registry: reg, env, refresh: noop, log: noop });
    unregisterWindows({ registry: reg, env, refresh: noop, log: noop });
    expect(reg.get('HKCU\\Software\\Classes\\.vdmd', '')).toBeNull();
    expect([...reg.store.keys()].filter((kk) => kk.includes('vdmd.document'))).toEqual([]);
    expect(existsSync(shim)).toBe(false);
    expect(existsSync(join(env.LOCALAPPDATA, 'vdmd', 'register-manifest.json'))).toBe(false);
  });

  it('unregister restores a previous .vdmd association, even after registering twice', () => {
    const reg = mockRegistry({ 'hkcu\\software\\classes\\.vdmd|': 'Other.Editor' });
    registerWindows({ registry: reg, env, refresh: noop, log: noop });
    registerWindows({ registry: reg, env, refresh: noop, log: noop });
    expect(reg.get('HKCU\\Software\\Classes\\.vdmd', '').value).toBe('vdmd.Document');
    unregisterWindows({ registry: reg, env, refresh: noop, log: noop });
    expect(reg.get('HKCU\\Software\\Classes\\.vdmd', '').value).toBe('Other.Editor');
  });

  it('unregister leaves a .vdmd association that someone else changed later', () => {
    const reg = mockRegistry();
    registerWindows({ registry: reg, env, refresh: noop, log: noop });
    reg.set('HKCU\\Software\\Classes\\.vdmd', '', 'Chosen.Later');
    unregisterWindows({ registry: reg, env, refresh: noop, log: noop });
    expect(reg.get('HKCU\\Software\\Classes\\.vdmd', '').value).toBe('Chosen.Later');
  });

  it('the shim quotes the file path and hides the window', () => {
    const s = shimScript('C:\\node.exe', 'C:\\repo\\bin\\vdmd.js');
    expect(s).toContain('Chr(34) & WScript.Arguments(0) & Chr(34)');
    expect(s).toContain(', 0, False');
  });
});

describe('vdmd register on Linux', () => {
  it('writes and removes the desktop file and mime definition', () => {
    const lenv = { XDG_DATA_HOME: mkdtempSync(join(tmpdir(), 'vdmd-xdg-')) };
    const ran = [];
    registerLinux({ env: lenv, run: (c) => ran.push(c), log: noop });
    const desktop = join(lenv.XDG_DATA_HOME, 'applications', 'vdmd-open.desktop');
    expect(readFileSync(desktop, 'utf8')).toContain(' open %f');
    expect(existsSync(join(lenv.XDG_DATA_HOME, 'mime', 'packages', 'vdmd.xml'))).toBe(true);
    expect(ran).toContain('xdg-mime');
    unregisterLinux({ env: lenv, run: () => {}, log: noop });
    expect(existsSync(desktop)).toBe(false);
    expect(existsSync(join(lenv.XDG_DATA_HOME, 'mime', 'packages', 'vdmd.xml'))).toBe(false);
  });

  it('macOS reports that it is not supported', async () => {
    await expect(registerCommand('register', { platform: 'darwin' })).rejects.toThrow(/macOS/);
  });
});
