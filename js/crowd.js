/* 一大群方塊小朋友一起畫（InstancedMesh）：操場的健康操快閃、拔河共用
   每種「性別＋服裝」各做一個樣本，每個部位的小方塊先合併；之後所有小朋友的同一個部位一次畫完，
   不管幾個人，整群只要幾十次繪圖（平板也跑得動）。
   每個小朋友本身只是一組看不見的「骨架」（身體＋左右手腳的轉軸）：動作照樣轉骨架，每張畫面呼叫 sync() 把位置抄過去。 */
import * as THREE from 'three';
import { makeBlockPerson, mergeStatic } from './blocks.js?v=403';
import { scene, AVATAR_SCALE } from './app.js?v=403';

// 操場中心（公尺）、南北半寬：campus-data 的 outdoor.track
const C = window.CAMPUS, S = C.PX_PER_M, [OX, OY] = C.ORIGIN, TR = C.outdoor.track;
export const FIELD = { x: (TR.center[0] - OX) / S, z: (TR.center[1] - OY) / S, halfZ: TR.size[1] / S / 2 };

const LIMBS = ['armL', 'armR', 'legL', 'legR', 'shinL', 'shinR'];
const UNDER = { shinL: 'legL', shinR: 'legR' };                  // 小腿（膝蓋）掛在大腿底下

/** max：最多幾個人；回傳 { group, kid(gender, outfit), sync(list), clear() } */
export function makeCrowd(max) {
  const group = new THREE.Group(); group.visible = false; scene.add(group);
  const protos = {};
  function proto(gender, outfit) {
    const key = `${gender}/${outfit}`;
    if (protos[key]) return protos[key];
    const p = makeBlockPerson(gender);
    p.userData.setOutfit(outfit);
    for (const [k, v] of Object.entries(p.userData.limbs)) v.name = k;
    const groups = []; p.traverse((x) => { if (x.isGroup) groups.push(x); });
    for (const grp of groups) {
      for (const m of grp.children.filter((x) => x.isMesh && !x.visible)) grp.remove(m);
      mergeStatic(grp.children.filter((x) => x.isMesh && !Array.isArray(x.material)), grp, 1000);
    }
    const parts = [], pivots = {};
    for (const k of LIMBS) pivots[k] = p.userData.limbs[k]?.position.clone();
    p.traverse((m) => {
      if (!m.isMesh || !m.visible) return;
      m.updateMatrix();
      const inst = new THREE.InstancedMesh(m.geometry, m.material, max);
      inst.count = 0; inst.frustumCulled = false; inst.castShadow = false; inst.receiveShadow = false;
      group.add(inst);
      parts.push({ inst, local: m.matrix.clone(), limb: m.parent === p ? null : m.parent.name });
    });
    return (protos[key] = { parts, pivots });
  }
  /** 做一個骨架（還不會畫出來，要 sync） */
  function kid(gender, outfit = 'uniform', scale = AVATAR_SCALE) {
    const P = proto(gender, outfit), g = new THREE.Group();
    g.rotation.order = 'YXZ';                                       // 先轉方向，再往前後傾（拔河往後倒）
    g.userData.limbs = {};
    for (const k of LIMBS) { if (!P.pivots[k]) continue; const pv = new THREE.Group(); pv.position.copy(P.pivots[k]); (UNDER[k] ? g.userData.limbs[UNDER[k]] : g).add(pv); g.userData.limbs[k] = pv; }
    g.userData.key = `${gender}/${outfit}`;
    g.scale.setScalar(scale);
    return g;
  }
  const M4 = new THREE.Matrix4();
  /** list：骨架陣列（或 { g } 陣列） */
  function sync(list) {
    for (const [key, P] of Object.entries(protos)) {
      let i = 0;
      for (const it of list) {
        const g = it.isObject3D ? it : it.g;
        if (g.userData.key !== key) continue;
        g.updateMatrixWorld(true);
        for (const pt of P.parts) pt.inst.setMatrixAt(i, M4.multiplyMatrices(pt.limb ? g.userData.limbs[pt.limb].matrixWorld : g.matrixWorld, pt.local));
        i++;
      }
      for (const pt of P.parts) { pt.inst.count = i; pt.inst.instanceMatrix.needsUpdate = true; }
    }
  }
  return { group, kid, sync, clear: () => sync([]) };
}

/** 手腳歸零 */
export function restPose(g) {
  for (const k of LIMBS) g.userData.limbs[k].rotation.set(0, 0, 0);
  g.rotation.x = g.rotation.z = 0;
}

/* ---- 拔河場地（北邊籃球場靠司令臺那半邊）：繩子東西向橫放，正中間綁紅布條；地上紅色中線、兩條白色勝負線 ---- */
export const TUG = { x: FIELD.x, z: FIELD.z - 8.2, half: 7.5, win: 1.5 };
let hemp = null;
/** 麻繩（沿 x 軸、中心在原點）＋中間的紅布條 */
export function makeRope(len) {
  hemp ||= (() => {
    const cv = document.createElement('canvas'); cv.width = 64; cv.height = 16;
    const c = cv.getContext('2d'); c.fillStyle = '#c9a66b'; c.fillRect(0, 0, 64, 16);
    c.strokeStyle = '#8f6f3e'; c.lineWidth = 3;
    for (let x = -16; x < 80; x += 8) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x + 10, 16); c.stroke(); }   // 一股一股扭在一起
    const tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace; tx.wrapS = tx.wrapT = THREE.RepeatWrapping;
    return tx;
  })();
  const tx = hemp.clone(); tx.needsUpdate = true; tx.repeat.set(1, len * 4);
  const g = new THREE.Group();
  const r = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, len, 10).rotateZ(Math.PI / 2), new THREE.MeshLambertMaterial({ map: tx }));
  g.add(r);
  const red = new THREE.MeshLambertMaterial({ color: '#d8302c' });
  const knot = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.12), red); g.add(knot);
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.32, 0.02), red); tail.position.y = -0.18; g.add(tail);
  return g;
}
