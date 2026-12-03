import{burnN as e}from"./zoneProbe.js?v=5b29299b5b62";onmessage=n=>{const o=Number(n.data);e(o);const r=performance.now();e(o),postMessage(performance.now()-r)};
