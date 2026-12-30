import{burnN as e}from"./zoneProbe.js?v=192a700b3f2f";onmessage=n=>{const o=Number(n.data);e(o);const r=performance.now();e(o),postMessage(performance.now()-r)};
