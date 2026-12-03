import{burnN as e}from"./zoneProbe.js?v=5bf0a3d8a9df";onmessage=n=>{const o=Number(n.data);e(o);const r=performance.now();e(o),postMessage(performance.now()-r)};
