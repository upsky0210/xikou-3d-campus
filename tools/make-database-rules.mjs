#!/usr/bin/env node
/* 產生 database.rules.json（Realtime Database 規則：同學在線上）
 *
 *   node tools/make-database-rules.mjs
 *
 * Realtime Database 的規則不能寫函式，同樣的條件要重複好幾次，所以用這支組起來；要改規則改這裡，不要直接改 json。
 * 產生之後要把 database.rules.json 的內容貼到 Firebase 主控台 → Realtime Database → 規則 → 發布，才會生效。
 * 測試：node tools/test-database-rules.mjs */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const EMAIL = 'auth.token.email.toLowerCase()';
const TEACHER = `${EMAIL}.matches(/^[^@]+@skps[.]tp[.]edu[.]tw$/)`;
const STUDENT = `${EMAIL}.matches(/^[^@]+@st[.]skps[.]tp[.]edu[.]tw$/)`;
const SCHOOL = `auth != null && auth.token.email_verified === true && (${TEACHER} || ${STUDENT})`;
const KEY = `${EMAIL}.replace('.', ',')`;
const ADMIN = `${SCHOOL} && root.child('online/admins/' + ${KEY}).val() === true`;
const CFG = (k) => `root.child('online/config/${k}').val()`;
const HOUR = '((now + 28800000) % 86400000)';
// 可以加入：學校帳號、總開關開、在開放時段、（全校開放 或 測試名單 或 管理員）、沒有被停用
const CAN = `${SCHOOL} && ${CFG('on')} === true && ${HOUR} >= ${CFG('from')} * 3600000 && ${HOUR} < ${CFG('to')} * 3600000`
  + ` && (${CFG('stage')} === 'all' || root.child('online/testers/' + ${KEY}).val() === true || root.child('online/admins/' + ${KEY}).val() === true)`
  + ` && !root.child('online/blocked/' + auth.uid).exists()`;
// 自己的那一格：刪除隨時可以（斷線、離開），寫入要符合 CAN；管理員可以刪別人的
const OWN = `(auth != null && auth.uid === $uid && (!newData.exists() || (${CAN}))) || (!newData.exists() && ${ADMIN})`;
// 老師：名字一定是「○○老師」，○○ 要是自己 Google 名字裡的一段（不能冒用別人）
const TNAME = `newData.isString() && newData.val().length >= 3 && newData.val().length <= 40 && newData.val().endsWith('老師') && auth.token.name.contains(newData.val().replace('老師', ''))`;
const NAME = `newData.isString() && newData.val().length >= 1 && newData.val().length <= 40 && (auth.token.name === newData.val() || auth.token.name === newData.val() + newData.val() || auth.token.name === newData.val() + ' ' + newData.val())`;

// ---- 找同學比賽（一對一）：js/match-net.js ----
// 比賽代號：投籃、拔河、游泳、羽球、桌球，原地玩的剪刀石頭布、看這邊、默契大考驗、終極密碼；要跟 js/match-net.js 的 GAMES 一樣
const GAMES = 'shoot|tug|swim|bad|pp|rps|look|heart|bomb';
const GAME_OK = `newData.isString() && newData.val().matches(/^(${GAMES})$/)`;
const MATCH_ON = "root.child('online/config/match').val() !== false";            // 管理員可以關掉比賽（沒有這一欄＝開）
const ID_RE = '/^[A-Za-z0-9_-]{6,64}$/', VENUE_RE = '/^[a-z]{1,8}_[-_0-9A-Za-z]{1,40}$/';
// photo-blocks 人偶的代號：要跟 js/figure-import.js 的 FIGURE_RE 一樣（7 個顏色＋固定選項，夾帶不了文字）
const FIG_RE = '/^1[0-9a-f]{42}[0-3][0-3][0-6][0-3][0-4][0-4][0-7][0-9a-f](0[0-9]|1[0-6])$/';
const FIG_FROM = Date.UTC(2027, 0, 4) - 8 * 3600e3;                                // 2027/01/04 0:00 開放；跟 js/event-dates.js 的 FIGURE_FROM 一樣
const FIG_CAN = `(now >= ${FIG_FROM} || root.child('online/figEarly/' + ${KEY}).val() === true || root.child('online/admins/' + ${KEY}).val() === true)`;
const PL = (u) => `root.child('online/players/' + ${u})`;
const UP4 = 'newData.parent().parent().parent().parent()';                         // inv/$to/$from/欄位 → online
// 比賽的兩位選手才讀得到、寫得到自己那一格
const IN_MATCH = (who) => `(root.child('online/match/' + $id + '/a').val() === ${who} || root.child('online/match/' + $id + '/b').val() === ${who})`;

const rules = {
  rules: {
    '.read': false,
    '.write': false,
    online: {
      config: {
        '.read': SCHOOL,
        '.write': ADMIN,
        '.validate': "newData.hasChildren(['on', 'stage', 'from', 'to'])",
        on: { '.validate': 'newData.isBoolean()' },
        stage: { '.validate': "newData.val() === 'test' || newData.val() === 'all'" },
        from: { '.validate': 'newData.isNumber() && newData.val() >= 0 && newData.val() <= 24' },
        to: { '.validate': 'newData.isNumber() && newData.val() >= 0 && newData.val() <= 24' },
        chat: { '.validate': 'newData.isBoolean()' },                         // false＝只留動作、不能說話（沒有這一欄＝可以說話）
        match: { '.validate': 'newData.isBoolean()' },                        // false＝不能找同學比賽（沒有這一欄＝可以）
        figure: { '.validate': 'newData.isBoolean()' },                       // true＝別人看得到 photo-blocks 人偶（沒有這一欄＝看不到）
        $other: { '.validate': false },
      },
      admins: { $key: { '.read': `${SCHOOL} && ${KEY} === $key` } },
      testers: {
        '.read': ADMIN,
        $key: { '.read': `${SCHOOL} && ${KEY} === $key`, '.write': ADMIN, '.validate': 'newData.val() === true' },
      },
      // 老師分身：信箱 → NPC 固定編號（3DS-三位數，js/npcs.js 的 id）。只有管理員能寫；老師只讀得到自己那一格，學生讀不到
      staffLook: {
        '.read': ADMIN,
        $key: { '.read': `${SCHOOL} && ${KEY} === $key`, '.write': ADMIN, '.validate': 'newData.isString() && newData.val().matches(/^3DS-[0-9]{3}$/)' },
      },
      // 人偶提早名單：開放日期前可以先用 photo-blocks 人偶的帳號。只有管理員能改，自己只讀得到自己那一格
      figEarly: {
        '.read': ADMIN,
        $key: { '.read': `${SCHOOL} && ${KEY} === $key`, '.write': ADMIN, '.validate': 'newData.val() === true' },
      },
      blocked: {
        '.read': ADMIN,
        $uid: { '.read': 'auth != null && auth.uid === $uid', '.write': ADMIN, '.validate': 'newData.isString() && newData.val().length <= 40' },
      },
      players: {
        '.read': CAN,
        $uid: {
          '.write': OWN,
          '.validate': "newData.hasChildren(['n', 'r', 'g', 'o', 'f', 't'])",
          n: { '.validate': `(${TEACHER} && ${TNAME}) || (${STUDENT} && ${NAME})` },
          r: { '.validate': `(newData.val() === 't' && ${TEACHER}) || (newData.val() === 's' && ${STUDENT})` },
          g: { '.validate': "newData.val() === 'boy' || newData.val() === 'girl'" },
          o: { '.validate': 'newData.isString() && newData.val().length <= 24 && newData.val().matches(/^[-a-z]+$/)' },
          f: { '.validate': 'newData.isString() && newData.val().matches(/^[B1-5][1F]$/)' },
          t: { '.validate': 'newData.val() === now' },
          p: { '.validate': `newData.isString() && newData.val().matches(${FIG_RE}) && ${FIG_CAN}` },   // 自己做的人偶（開關 config.figure 由網站處理：關掉就不送、也不畫）
          k: { '.validate': `(${TEACHER} || ${STUDENT}) && root.child('online/staffLook/' + ${KEY}).exists() && (newData.val() === root.child('online/staffLook/' + ${KEY}).val() || newData.val() === root.child('online/staffLook/' + ${KEY}).val() + 'b')` },   // 分身：只能是管理員綁在自己信箱的編號，或它的第二個造型（編號後面加 b，例如 3DS-901b）；沒有這一欄＝學生造型
          $other: { '.validate': false },
        },
      },
      // 說話、動作：只能是固定的代號（s1～s5 話、a1～a4 動作），同一人至少隔 4 秒；要先有名牌、樓層一樣；管理員關了說話（chat=false）就只剩動作
      act: {
        $floor: {
          '.read': CAN,
          $uid: {
            '.write': OWN,
            '.validate': "$floor.matches(/^[B1-5][1F]$/) && newData.hasChildren(['k', 't']) && newData.parent().parent().parent().child('players').child($uid).child('f').val() === $floor && (!data.exists() || newData.child('t').val() >= data.child('t').val() + 4000)",
            k: { '.validate': "newData.isString() && newData.val().matches(/^(a[1-4]|s[1-5])$/) && (newData.val().matches(/^a/) || root.child('online/config/chat').val() !== false)" },
            t: { '.validate': 'newData.val() === now' },
            $other: { '.validate': false },
          },
        },
      },
      // 紀錄：每次說話、動作記一筆，只有管理員讀得到、刪得掉（網站每次開管理面板會清掉 190 天前的）
      log: {
        '.read': ADMIN,
        '.indexOn': ['t', 'k'],                                   // k：管理面板「📊 比賽次數」只抓比賽的紀錄
        $id: {
          '.write': `(newData.exists() && !data.exists() && newData.child('u').val() === auth.uid && (${CAN})) || (!newData.exists() && (${ADMIN}))`,
          '.validate': "$id.matches(/^[0-9]+_[A-Za-z0-9]+$/) && newData.hasChildren(['u', 'n', 'k', 'f', 't'])",
          u: { '.validate': 'newData.isString() && newData.val().length <= 40' },
          n: { '.validate': "newData.val() === root.child('online/players/' + newData.parent().child('u').val() + '/n').val()" },
          k: { '.validate': `newData.isString() && newData.val().matches(/^(a[1-4]|s[1-5]|[ise]_(${GAMES}))$/)` },   // i_邀請、s_開始、e_結束
          o: { '.validate': 'newData.isString() && newData.val().length <= 40' },                               // 比賽：對手的名字
          r: { '.validate': 'newData.isString() && newData.val().matches(/^[0-9]{1,2}:[0-9]{1,2}$/)' },        // 比賽：比分（我：對手）
          f: { '.validate': 'newData.isString() && newData.val().matches(/^[B1-5][1F]$/)' },
          t: { '.validate': 'newData.val() === now' },
          $other: { '.validate': false },
        },
      },
      // 邀請：online/inv/{被邀請的人}/{邀請的人} { g 比賽, t 時間, ok 比賽編號（答應時填） }
      //   邀請的人送出、取消；被邀請的人拒絕（刪掉）或答應（填 ok，同時建立比賽）。兩個人要在線上、同一層樓
      inv: {
        $to: {
          '.read': `auth != null && auth.uid === $to && (${CAN})`,
          $from: {
            '.read': 'auth != null && auth.uid === $from',
            '.write': `auth != null && ((auth.uid === $from && (!newData.exists() || ((${CAN}) && ${MATCH_ON}))) || (auth.uid === $to && (!newData.exists() || (data.exists() && (${CAN})))))`,
            '.validate': `$from !== $to && newData.hasChildren(['g', 't']) && ${PL('$from')}.exists() && ${PL('$to')}.exists() && ${PL('$from')}.child('f').val() === ${PL('$to')}.child('f').val()`,
            g: { '.validate': `${GAME_OK} && (!data.exists() || newData.val() === data.val() || auth.uid === $from)` },
            // 送邀請要同時更新 it/自己（至少隔 8 秒）：不能一直洗邀請
            t: { '.validate': `(auth.uid === $from && newData.val() === now && ${UP4}.child('it/' + $from).val() === now) || (data.exists() && newData.val() === data.val())` },
            ok: { '.validate': `auth.uid === $to && newData.isString() && newData.val().matches(${ID_RE}) && ${UP4}.child('match/' + newData.val() + '/a').val() === $from && ${UP4}.child('match/' + newData.val() + '/b').val() === $to` },
            $other: { '.validate': false },
          },
        },
      },
      it: {
        $uid: {
          '.read': 'auth != null && auth.uid === $uid',
          '.write': `auth != null && auth.uid === $uid && (${CAN})`,
          '.validate': 'newData.val() === now && (!data.exists() || now - data.val() >= 8000)',
        },
      },
      // 比賽：online/match/{編號} { a 邀請的人, b 被邀請的人, g 比賽, s 亂數種子, v 場地, t 時間, p: { uid: 自己的即時狀態 } }
      //   被邀請的人答應時建立（要有對應的邀請）；兩位選手、和在線上的人（觀戰：走到場地旁邊看得到球）讀得到，但不能列出全部比賽；
      //   任何一位選手都可以整場刪掉（離開、斷線）
      match: {
        $id: {
          '.read': `auth != null && (data.child('a').val() === auth.uid || data.child('b').val() === auth.uid || (${CAN}))`,
          '.write': `auth != null && ((!data.exists() && newData.child('b').val() === auth.uid && (${CAN}) && ${MATCH_ON} && root.child('online/inv/' + auth.uid + '/' + newData.child('a').val() + '/g').val() === newData.child('g').val()) || (!newData.exists() && (data.child('a').val() === auth.uid || data.child('b').val() === auth.uid)))`,
          '.validate': `$id.matches(${ID_RE}) && newData.hasChildren(['a', 'b', 'g', 's', 'v', 't']) && newData.child('a').val() !== newData.child('b').val()`,
          a: { '.validate': 'newData.isString() && newData.val().length <= 40 && (!data.exists() || newData.val() === data.val())' },
          b: { '.validate': 'newData.isString() && newData.val().length <= 40 && (!data.exists() || newData.val() === data.val())' },
          g: { '.validate': `${GAME_OK} && (!data.exists() || newData.val() === data.val())` },
          s: { '.validate': 'newData.isNumber() && newData.val() >= 0 && newData.val() < 1000000000 && (!data.exists() || newData.val() === data.val())' },
          v: { '.validate': `newData.isString() && newData.val().matches(${VENUE_RE}) && (!data.exists() || newData.val() === data.val())` },
          t: { '.validate': 'newData.val() === now || (data.exists() && newData.val() === data.val())' },
          // 自己的即時狀態：只能是一層的數字、是非、短字串（不能放長文字）
          p: {
            $uid: {
              '.write': `auth != null && auth.uid === $uid && ${IN_MATCH('$uid')}`,
              $k: { '.validate': "$k.matches(/^[a-z][a-z0-9]{0,7}$/) && (newData.isNumber() || newData.isBoolean() || (newData.isString() && newData.val().length <= 60))" },
            },
          },
          $other: { '.validate': false },
        },
      },
      // 場地：online/venue/{場地} 比賽編號。一個場地同時只給一場；比完、斷線就放掉；比賽已經不在的，誰都可以清掉
      venue: {
        '.read': CAN,
        $v: {
          '.write': `auth != null && ((!data.exists() && (${CAN}) && newData.parent().parent().child('match/' + newData.val() + '/b').val() === auth.uid) || (!newData.exists() && (root.child('online/match/' + data.val() + '/a').val() === auth.uid || root.child('online/match/' + data.val() + '/b').val() === auth.uid || (${SCHOOL} && !root.child('online/match/' + data.val()).exists()))))`,
          '.validate': `$v.matches(${VENUE_RE}) && newData.isString() && newData.parent().parent().child('match/' + newData.val() + '/v').val() === $v`,
        },
      },
      pos: {
        $floor: {
          '.read': CAN,
          $uid: {
            '.write': OWN,
            // 要先有名牌（players），而且樓層跟名牌一樣：不能當隱形人、不能同時出現在好幾層
            '.validate': "$floor.matches(/^[B1-5][1F]$/) && newData.isString() && newData.val().length <= 30 && newData.val().matches(/^[-0-9]+,[-0-9]+,[0-9]+,[01],[-0-9]+$/) && newData.parent().parent().parent().child('players').child($uid).child('f').val() === $floor",
          },
        },
      },
    },
  },
};
const out = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'database.rules.json');
fs.writeFileSync(out, JSON.stringify(rules, null, 2) + '\n');
console.log('已產生', out);
