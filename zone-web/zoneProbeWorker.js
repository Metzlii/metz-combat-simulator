import{burnN as e}from"./zoneProbe.js?v=d5ce89f8b2e4";onmessage=n=>{const o=Number(n.data);e(o);const r=performance.now();e(o),postMessage(performance.now()-r)};
