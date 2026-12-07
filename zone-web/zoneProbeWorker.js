import{burnN as e}from"./zoneProbe.js?v=8e60e570e8c4";onmessage=n=>{const o=Number(n.data);e(o);const r=performance.now();e(o),postMessage(performance.now()-r)};
