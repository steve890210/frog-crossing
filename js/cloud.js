'use strict';
/* ================= 雲端存檔（Google Firebase，方案 B：這個遊戲自己的 Firebase 專案） =================
   做法跟「小小農場」一樣：
   - 大人用 Google 帳號登入一次，之後每次過關或離開遊戲都會把進度上傳到雲端。
   - 換一台平板：登入同一個 Google 帳號 →「☁️ 雲端存檔」→「從雲端讀取」。
   - 沒有網路時照常存在這台平板，連上網路後再上傳。
   - 安全規則（在 Firebase 控制台設定）：每個人只能讀寫 users/<自己的 uid>/ 底下的資料。

   ⚠️ 測試版：Firebase 專案還沒建立，所以 FB_CONFIG 是 null，雲端按鈕會顯示「還沒設定」。
   建好專案後，把 Firebase 控制台給的設定貼到下面就能用（那是公開的網頁設定，不是密碼）。 */
const FB_CONFIG = null;
const FB_VER = '10.12.2';

const Cloud = {
  ready: false, failed: false, user: null, loading: null, auth: null, db: null,
  configured: () => !!FB_CONFIG,
  load() {
    if (!FB_CONFIG) return Promise.resolve(false);
    if (this.loading) return this.loading;
    this.loading = new Promise(res => {
      const libs = ['app', 'auth', 'firestore']; let i = 0;
      const next = () => {
        if (i >= libs.length) {
          try {
            firebase.initializeApp(FB_CONFIG); this.auth = firebase.auth(); this.db = firebase.firestore();
            this.db.enablePersistence({ synchronizeTabs: true }).catch(() => {});
            this.auth.onAuthStateChanged(u => { this.user = u; });
            this.auth.getRedirectResult().catch(() => {});
            this.ready = true;
          } catch (e) { console.warn(e); this.failed = true; }
          res(this.ready); return;
        }
        const s = document.createElement('script');
        s.src = `https://www.gstatic.com/firebasejs/${FB_VER}/firebase-${libs[i]}-compat.js`;
        s.onload = () => { i++; next(); };
        s.onerror = () => { this.failed = true; this.loading = null; res(false); };
        document.head.appendChild(s);
      };
      next();
    });
    return this.loading;
  },
  async waitUser() {
    await this.load(); if (!this.ready) return null;
    await new Promise(r => { const off = this.auth.onAuthStateChanged(() => { off(); r(); }); });
    return this.user;
  },
  /* 一定要在手指點下去的同一瞬間呼叫（中間不能有 await），不然平板會把登入視窗擋掉 */
  signIn() {
    if (!this.ready) return Promise.reject(Object.assign(new Error('no-net'), { code: 'no-net' }));
    const p = new firebase.auth.GoogleAuthProvider(); p.setCustomParameters({ prompt: 'select_account' });
    return this.auth.signInWithPopup(p).then(r => { this.user = r.user; return r.user; });
  },
  async signOut() { if (this.auth) await this.auth.signOut(); this.user = null; },
  doc() { return this.db.collection('users').doc(this.user.uid).collection('saves').doc('main'); },
  async upload(save) {
    if (!this.user) return false;
    await this.doc().set({ data: JSON.stringify(save), savedAt: save.savedAt || Date.now(), ver: GAME_VERSION,
      cleared: Object.keys(save.cleared || {}).length });
    return true;
  },
  async download() { const s = await this.doc().get(); return s.exists ? s.data() : null; },
  /* 沒網路時 Firestore 會先排隊，連上網再送出 */
  autoUpload(save) { if (!this.user) return; this.upload(save).catch(e => console.warn('cloud upload', e)); },
};

const maskMail = m => m ? m.replace(/^(.{2}).*(@.*)$/, '$1***$2') : '';
