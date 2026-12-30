import{burnN as e}from"./zoneProbe.js?v=0f18cdb65f2c";onmessage=n=>{const o=Number(n.data);e(o);const r=performance.now();e(o),postMessage(performance.now()-r)};
