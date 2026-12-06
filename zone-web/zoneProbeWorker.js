import{burnN as e}from"./zoneProbe.js?v=5d5f7bbe315f";onmessage=n=>{const o=Number(n.data);e(o);const r=performance.now();e(o),postMessage(performance.now()-r)};
