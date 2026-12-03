import{burnN as e}from"./zoneProbe.js?v=eb4920a9e6e2";onmessage=n=>{const o=Number(n.data);e(o);const r=performance.now();e(o),postMessage(performance.now()-r)};
