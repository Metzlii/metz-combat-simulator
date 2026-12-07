import{burnN as e}from"./zoneProbe.js?v=b4c5856e1efa";onmessage=n=>{const o=Number(n.data);e(o);const r=performance.now();e(o),postMessage(performance.now()-r)};
