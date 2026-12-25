import{burnN as e}from"./zoneProbe.js?v=d607c2f4d42f";onmessage=n=>{const o=Number(n.data);e(o);const r=performance.now();e(o),postMessage(performance.now()-r)};
