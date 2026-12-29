import{burnN as e}from"./zoneProbe.js?v=3eada776c4e1";onmessage=n=>{const o=Number(n.data);e(o);const r=performance.now();e(o),postMessage(performance.now()-r)};
