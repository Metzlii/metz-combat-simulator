import{burnN as e}from"./zoneProbe.js?v=0d13c766b3d8";onmessage=n=>{const o=Number(n.data);e(o);const r=performance.now();e(o),postMessage(performance.now()-r)};
