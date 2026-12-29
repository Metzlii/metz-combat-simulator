import{burnN as e}from"./zoneProbe.js?v=0b916c6c30c0";onmessage=n=>{const o=Number(n.data);e(o);const r=performance.now();e(o),postMessage(performance.now()-r)};
