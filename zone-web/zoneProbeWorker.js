import{burnN as e}from"./zoneProbe.js?v=08c4f185f8a9";onmessage=n=>{const o=Number(n.data);e(o);const r=performance.now();e(o),postMessage(performance.now()-r)};
