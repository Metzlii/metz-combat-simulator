import{burnN as e}from"./zoneProbe.js?v=3be5e5c3b9a3";onmessage=n=>{const o=Number(n.data);e(o);const r=performance.now();e(o),postMessage(performance.now()-r)};
