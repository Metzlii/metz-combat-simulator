import{burnN as e}from"./zoneProbe.js?v=6aed552a5bfb";onmessage=n=>{const o=Number(n.data);e(o);const r=performance.now();e(o),postMessage(performance.now()-r)};
