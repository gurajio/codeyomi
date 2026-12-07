// 自動テスト用: CE_SELFTEST='{"folder":..,"file":..,"start":..,"end":..,"outDir":..}' npm start
const { app } = require('electron');
const fs = require('fs');
const path = require('path');

module.exports = (win) => {
  const cfg = JSON.parse(process.env.CE_SELFTEST);
  const wc = win.webContents;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const js = (code) => wc.executeJavaScript(code, true);
  const shot = async (name) => fs.writeFileSync(path.join(cfg.outDir, name), (await wc.capturePage()).toPNG());
  wc.once('did-finish-load', async () => {
    try {
      await sleep(600);
      await shot('1-welcome.png');
      await js(`window.__ce.openFolder(${JSON.stringify(cfg.folder)})`);
      await js(`window.__ce.openFile(${JSON.stringify(cfg.file)})`);
      if (cfg.provider) await js(`document.getElementById('provider').value = ${JSON.stringify(cfg.provider)}`);
      await sleep(300);
      await js(`window.__ce.scrollToLine(${cfg.start}, ${cfg.end}); window.__ce.selectLines(${cfg.start}, ${cfg.end})`);
      await sleep(300);
      wc.focus();
      wc.sendInputEvent({ type: 'keyDown', keyCode: 'E', modifiers: ['meta'] });
      wc.sendInputEvent({ type: 'keyUp', keyCode: 'E', modifiers: ['meta'] });
      const t0 = Date.now();
      await sleep(2000);
      while ((await js('window.__ce.busy()')) > 0 && Date.now() - t0 < (cfg.timeout || 180000)) await sleep(1000);
      await sleep(600);
      await shot('2-answer.png');
      const dump = await js(`({prompt: document.querySelector('details.sent pre')?.textContent, answer: document.querySelector('.turn.md')?.innerText, status: document.querySelector('.status')?.innerText, cards: document.querySelectorAll('.card').length})`);
      fs.writeFileSync(path.join(cfg.outDir, 'result.json'), JSON.stringify(dump, null, 2));
      await js('window.__ce.openSettings()');
      await sleep(500);
      await shot('3-settings.png');
    } catch (e) {
      fs.writeFileSync(path.join(cfg.outDir, 'error.txt'), String(e.stack || e));
    }
    app.quit();
  });
};
