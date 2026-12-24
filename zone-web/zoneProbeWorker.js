import{burnN as e}from"./zoneProbe.js?v=f488f1119d5b";onmessage=n=>{const o=Number(n.data);e(o);const r=performance.now();e(o),postMessage(performance.now()-r)};
