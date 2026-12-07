import{burnN as e}from"./zoneProbe.js?v=9c3dff5fa4f4";onmessage=n=>{const o=Number(n.data);e(o);const r=performance.now();e(o),postMessage(performance.now()-r)};
